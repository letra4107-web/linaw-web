const express = require('express');
const { randomUUID } = require('node:crypto');
const crypto = require('crypto');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const { supabaseAdmin } = require('../config/supabase');
const { requireAuth, requireRole } = require('../middleware/auth');
const { parseDrillPdf } = require('../lib/pdfDrillParser');
const { validatePdfUpload } = require('../lib/pdfValidation');
const { uploadLimiter } = require('../lib/rateLimiters');
const { validateUuidParam, isGrade, isBoundedString } = require('../lib/validation');
const { createMaterialAccessService } = require('../services/materialAccess');
const { createSupabaseAuthorizationService } = require('../services/authorization');
const { createMessageProfilePhotoService } = require('../services/messageProfilePhotos');

const router = express.Router();
const materialAccess = createMaterialAccessService(supabaseAdmin);
const authorization = createSupabaseAuthorizationService(supabaseAdmin);
router.use(requireAuth, requireRole('teacher', 'admin'));

// Compliments are deliberately created through the API so a teacher can only
// send encouragement to a learner in an assigned section.
router.get('/compliments', async (req, res) => {
  try {
    if (req.userRole && req.userRole !== 'teacher') return res.status(403).json({ error: 'Para lamang sa guro ang mga papuri.' });
    const { data, error } = await supabaseAdmin.from('teacher_compliments')
      .select('id,student_id,difficulty,message,created_at')
      .eq('teacher_id', req.user.id).order('created_at', { ascending: false }).limit(100);
    if (error) throw error;
    res.json({ compliments: data || [] });
  } catch (err) {
    console.error('[teacher/compliments list]', err);
    res.status(500).json({ error: 'Hindi makuha ang mga papuri.' });
  }
});

router.post('/compliments', async (req, res) => {
  try {
    if (req.userRole && req.userRole !== 'teacher') return res.status(403).json({ error: 'Para lamang sa guro ang mga papuri.' });
    const { studentId, difficulty, message } = req.body || {};
    if (!/^[0-9a-f-]{36}$/i.test(String(studentId || '')) || !['needs_support', 'developing', 'confident'].includes(difficulty) || typeof message !== 'string' || !message.trim() || message.trim().length > 500) {
      return res.status(400).json({ error: 'Pumili ng mag-aaral, antas ng pagbasa, at maglagay ng papuri hanggang 500 karakter.' });
    }
    const { data: link, error: linkError } = await supabaseAdmin.from('teacher_student_links').select('student_id').eq('teacher_id', req.user.id).eq('student_id', studentId).maybeSingle();
    if (linkError) throw linkError;
    if (!link) return res.status(404).json({ error: 'Hindi kasama sa iyong klase ang mag-aaral na ito.' });
    const { data, error } = await supabaseAdmin.from('teacher_compliments').insert({ teacher_id: req.user.id, student_id: studentId, difficulty, message: message.trim() }).select('id,student_id,difficulty,message,created_at').single();
    if (error) throw error;
    res.status(201).json({ compliment: data });
  } catch (err) {
    console.error('[teacher/compliments create]', err);
    res.status(500).json({ error: 'Hindi mai-save ang papuri ngayon.' });
  }
});

router.get('/message-profile-photos', async (req, res) => {
  try {
    const result = await createMessageProfilePhotoService(supabaseAdmin).load(req.user.id, 'teacher');
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(result);
  } catch (error) {
    console.error('[teacher/message profile photos]', { code: error?.code });
    res.status(500).json({ error: 'Hindi makuha ang profile photos. Subukan muli.' });
  }
});

// The student learning-path RPC already defines when a module is complete.
// Expose only its safe summary after confirming the child belongs to the
// requesting teacher's roster.
router.get('/students/:studentId/modules', validateUuidParam('studentId'), async (req, res) => {
  try {
    const isRostered = await authorization.teacherStudent(req.user.id, req.params.studentId);
    if (!isRostered) return res.status(404).json({ error: "Wala sa iyong listahan ang mag-aaral." });
    const { data, error } = await supabaseAdmin.rpc('get_student_module_path', { p_student_id: req.params.studentId });
    if (error) throw error;
    const modules = Array.isArray(data?.modules) ? data.modules.map((module) => ({
      id: module.id,
      module_number: module.module_number,
      title: module.title,
      state: module.state,
      content_item_count: module.content_item_count,
      completed_content_item_count: module.completed_content_item_count,
    })) : [];
    res.json({ modules });
  } catch (err) {
    console.error('[teacher/student modules]', err);
    res.status(500).json({ error: "Hindi makuha ang progreso ng mag-aaral sa modyul." });
  }
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const extensionIsPdf = /\.pdf$/i.test(file.originalname || '');
    const mimeIsPdf = ['application/pdf', 'application/x-pdf'].includes(String(file.mimetype).toLowerCase());
    if (!extensionIsPdf || !mimeIsPdf) return cb(new Error("Mga PDF lamang ang pinapayagan."));
    cb(null, true);
  },
});

async function discardUnreferencedUpload(storagePath) {
  if (!storagePath) return;
  try {
    const { error } = await supabaseAdmin.storage.from('reading-materials').remove([storagePath]);
    if (error) console.error('[teacher/pdf cleanup]', error);
  } catch (error) { console.error('[teacher/pdf cleanup]', error); }
}

function metadataDefinitelyRejected(error) {
  // SQL statement/transaction rejection proves that this insert did not commit.
  // Connection failures and lost acknowledgements do not: retain the object so
  // a possibly committed material never loses its file.
  return /^(?:22|23|40|42|P0|XX)[0-9A-Z]{3}$/.test(error?.code || '') || ['PGRST204', 'PGRST205'].includes(error?.code);
}

// POST /teacher/pdf  (multipart: file) + fields: title, gradeLevel, level
router.post('/pdf', uploadLimiter, upload.single('file'), async (req, res) => {
  let unreferencedUploadPath = null;
  let cleanupAllowed = false;
  try {
    if (!req.file) return res.status(400).json({ error: "Walang PDF na naipadala. Pumili muna ng PDF." });
    const validation = validatePdfUpload(req.file);
    if (!validation.valid) return res.status(400).json({ error: validation.error });
    const { title, gradeLevel, level } = req.body || {};
    if (!isBoundedString(title, 160, { allowEmpty: false })) return res.status(400).json({ error: "Kailangan ang wastong pamagat na hindi lalampas sa 160 karakter." });
    if (gradeLevel && !isGrade(gradeLevel)) return res.status(400).json({ error: "Ang baitang ay dapat mula 1 hanggang 6." });

    const parsed = await pdfParse(req.file.buffer).catch(() => ({ text: '' }));

    const storagePath = `${req.user.id}/${randomUUID()}-${req.file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, '_')}`;
    const { error: uploadErr } = await supabaseAdmin.storage
      .from('reading-materials')
      .upload(storagePath, req.file.buffer, { contentType: 'application/pdf', upsert: false });
    if (uploadErr) throw uploadErr;
    unreferencedUploadPath = storagePath;
    cleanupAllowed = true;

    const { data: publicUrlData } = supabaseAdmin.storage.from('reading-materials').getPublicUrl(storagePath);

    cleanupAllowed = false;
    const { data: material, error: insertErr } = await supabaseAdmin
      .from('pdf_materials')
      .insert({
        teacher_id: req.user.id,
        title,
        storage_path: storagePath,
        storage_bucket: 'reading-materials',
        file_url: publicUrlData.publicUrl,
        legacy_public_url: publicUrlData.publicUrl,
        extracted_text: parsed.text || null,
        grade_level: gradeLevel ? Number(gradeLevel) : null,
        level: level || null,
      })
      .select()
      .single();
    if (insertErr) { cleanupAllowed = metadataDefinitelyRejected(insertErr); throw insertErr; }
    // The persisted material now owns this object. Never remove a referenced
    // file because a later optional mobile bridge operation fails.
    unreferencedUploadPath = null;

    // Bridge into mobile's pre-existing (separate) teacher_uploads table so students
    // see this PDF in the mobile app too, without any mobile app code changes -- mobile's
    // openUpload() already falls back to Linking.openURL() for any path starting with
    // "https://", so pointing it at our public reading-materials URL works as-is.
    const { error: bridgeErr } = await supabaseAdmin.from('teacher_uploads').insert({
      id: crypto.randomUUID(),
      uploader_id: req.user.id,
      path: publicUrlData.publicUrl,
      storage_bucket: 'reading-materials',
      storage_path: storagePath,
      legacy_public_url: publicUrlData.publicUrl,
      content_type: 'application/pdf',
      size: req.file.size,
      metadata: { title, completed: false },
    });
    if (bridgeErr) console.warn('[teacher/pdf upload] mobile bridge insert failed:', bridgeErr.message);

    res.json({ success: true, material });
  } catch (err) {
    console.error('[teacher/pdf upload]', err);
    if (cleanupAllowed) await discardUnreferencedUpload(unreferencedUploadPath);
    res.status(500).json({ error: "Hindi maipadala ang PDF na ito." });
  }
});

async function requireOwnedPdfMaterial(req, res) {
  const { id } = req.params;
  const { data: material, error } = await supabaseAdmin
    .from('pdf_materials')
    .select('id, teacher_id, storage_path, file_url')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!material || material.teacher_id !== req.user.id) {
    res.status(404).json({ error: "Hindi makita ang PDF." });
    return null;
  }
  return material;
}

// Compatibility abstraction for the future private-bucket migration. Existing
// viewers can keep using persisted URLs until both web and mobile are migrated.
router.get('/pdf/:id/access-url', validateUuidParam('id'), async (req, res) => {
  try {
    const material = await requireOwnedPdfMaterial(req, res);
    if (!material) return;
    res.json(await materialAccess.accessUrl(material));
  } catch (err) {
    console.error('[teacher/pdf access-url]', err);
    res.status(500).json({ error: "Hindi mabuksan ang PDF na ito." });
  }
});

router.get('/lessons/:id/access-url', validateUuidParam('id'), async (req, res) => {
  try {
    const { data: lesson, error } = await supabaseAdmin
      .from('lessons')
      .select('id, teacher_id, pdf_url, storage_bucket, storage_path, legacy_public_url')
      .eq('id', req.params.id)
      .maybeSingle();
    if (error) throw error;
    if (!lesson || lesson.teacher_id !== req.user.id) return res.status(404).json({ error: "Hindi makita ang aralin." });
    res.json(await materialAccess.accessUrl(lesson));
  } catch (err) {
    console.error('[teacher/lesson access-url]', err);
    res.status(500).json({ error: "Hindi mabuksan ang araling ito." });
  }
});

// PATCH /teacher/pdf/:id  { title, gradeLevel, level } -- edits metadata only,
// not the file itself (re-upload as a new material for that).
router.patch('/pdf/:id', validateUuidParam('id'), async (req, res) => {
  try {
    const material = await requireOwnedPdfMaterial(req, res);
    if (!material) return;

    const { title, gradeLevel, level } = req.body || {};
    if (!isBoundedString(title, 160, { allowEmpty: false })) return res.status(400).json({ error: "Kailangan ang wastong pamagat na hindi lalampas sa 160 karakter." });
    if (gradeLevel && !isGrade(gradeLevel)) return res.status(400).json({ error: "Ang baitang ay dapat mula 1 hanggang 6." });
    if (level && !isBoundedString(level, 50)) return res.status(400).json({ error: "Masyadong mahaba ang pangalan ng antas." });

    const { data: updated, error: updateErr } = await supabaseAdmin
      .from('pdf_materials')
      .update({
        title: String(title).trim(),
        grade_level: gradeLevel ? Number(gradeLevel) : null,
        level: level || null,
      })
      .eq('id', material.id)
      .select()
      .single();
    if (updateErr) throw updateErr;

    res.json({ success: true, material: updated });
  } catch (err) {
    console.error('[teacher/pdf edit]', err);
    res.status(500).json({ error: "Hindi maitala ang mga pagbabago." });
  }
});

// POST /teacher/pdf/:id/archive -- hides it from students' assignment lists
// (see migration 017) without deleting it or any attempt history.
router.post('/pdf/:id/archive', validateUuidParam('id'), async (req, res) => {
  try {
    const material = await requireOwnedPdfMaterial(req, res);
    if (!material) return;

    const { error: updateErr } = await supabaseAdmin
      .from('pdf_materials')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', material.id);
    if (updateErr) throw updateErr;

    res.json({ success: true });
  } catch (err) {
    console.error('[teacher/pdf archive]', err);
    res.status(500).json({ error: "Hindi mailipat sa arkibo ang PDF na ito." });
  }
});

// POST /teacher/pdf/:id/unarchive
router.post('/pdf/:id/unarchive', validateUuidParam('id'), async (req, res) => {
  try {
    const material = await requireOwnedPdfMaterial(req, res);
    if (!material) return;

    const { error: updateErr } = await supabaseAdmin.from('pdf_materials').update({ archived_at: null }).eq('id', material.id);
    if (updateErr) throw updateErr;

    res.json({ success: true });
  } catch (err) {
    console.error('[teacher/pdf unarchive]', err);
    res.status(500).json({ error: "Hindi maibalik mula sa arkibo ang PDF na ito." });
  }
});

// POST /teacher/pdf-drill  (multipart: file) + fields: title, gradeLevel, level
// Same upload as /pdf, plus geometric table parsing (see lib/pdfDrillParser.js)
// into scoreable syllable-drill items. Always lands as drill_status:
// 'pending_review' -- the teacher must review/edit parsed items via
// PATCH .../items before POST .../publish makes it visible to students.
router.post('/pdf-drill', uploadLimiter, upload.single('file'), async (req, res) => {
  let unreferencedUploadPath = null;
  let cleanupAllowed = false;
  try {
    if (!req.file) return res.status(400).json({ error: "Walang PDF na naipadala. Pumili muna ng PDF." });
    const validation = validatePdfUpload(req.file);
    if (!validation.valid) return res.status(400).json({ error: validation.error });
    const { title, gradeLevel, level } = req.body || {};
    if (!isBoundedString(title, 160, { allowEmpty: false })) return res.status(400).json({ error: "Kailangan ang wastong pamagat na hindi lalampas sa 160 karakter." });
    if (gradeLevel && !isGrade(gradeLevel)) return res.status(400).json({ error: "Ang baitang ay dapat mula 1 hanggang 6." });

    const { items: parsedItems, skipped } = await parseDrillPdf(req.file.buffer).catch((err) => {
      console.error('[teacher/pdf-drill parse]', err);
      return { items: [], skipped: [] };
    });

    const storagePath = `${req.user.id}/${randomUUID()}-${req.file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, '_')}`;
    const { error: uploadErr } = await supabaseAdmin.storage
      .from('reading-materials')
      .upload(storagePath, req.file.buffer, { contentType: 'application/pdf', upsert: false });
    if (uploadErr) throw uploadErr;
    unreferencedUploadPath = storagePath;
    cleanupAllowed = true;

    const { data: publicUrlData } = supabaseAdmin.storage.from('reading-materials').getPublicUrl(storagePath);

    cleanupAllowed = false;
    const { data: material, error: insertErr } = await supabaseAdmin
      .from('pdf_materials')
      .insert({
        teacher_id: req.user.id,
        title,
        storage_path: storagePath,
        storage_bucket: 'reading-materials',
        file_url: publicUrlData.publicUrl,
        legacy_public_url: publicUrlData.publicUrl,
        grade_level: gradeLevel ? Number(gradeLevel) : null,
        level: level || null,
        drill_status: 'pending_review',
      })
      .select()
      .single();
    if (insertErr) { cleanupAllowed = metadataDefinitelyRejected(insertErr); throw insertErr; }
    unreferencedUploadPath = null;

    let items = [];
    if (parsedItems.length > 0) {
      const { data: insertedItems, error: itemsErr } = await supabaseAdmin
        .from('pdf_drill_items')
        .insert(parsedItems.map((item) => ({ ...item, pdf_material_id: material.id })))
        .select();
      if (itemsErr) throw itemsErr;
      items = insertedItems;
    }

    res.json({ success: true, material, items, skippedCount: skipped.length });
  } catch (err) {
    console.error('[teacher/pdf-drill upload]', err);
    if (cleanupAllowed) await discardUnreferencedUpload(unreferencedUploadPath);
    res.status(500).json({ error: "Hindi maipadala ang PDF na ito." });
  }
});

async function requireOwnedDrillMaterial(req, res) {
  const { materialId } = req.params;
  const { data: material, error } = await supabaseAdmin
    .from('pdf_materials')
    .select('id, teacher_id, drill_status')
    .eq('id', materialId)
    .maybeSingle();
  if (error) throw error;
  if (!material || material.teacher_id !== req.user.id) {
    res.status(404).json({ error: "Hindi makita ang PDF." });
    return null;
  }
  return material;
}

// GET /teacher/pdf-drill/:materialId/items
router.get('/pdf-drill/:materialId/items', validateUuidParam('materialId'), async (req, res) => {
  try {
    const material = await requireOwnedDrillMaterial(req, res);
    if (!material) return;

    const { data: items, error } = await supabaseAdmin
      .from('pdf_drill_items')
      .select('*')
      .eq('pdf_material_id', material.id)
      .order('item_order', { ascending: true });
    if (error) throw error;

    res.json({ material, items: items || [] });
  } catch (err) {
    console.error('[teacher/pdf-drill items]', err);
    res.status(500).json({ error: "Hindi makuha ang mga tanong sa pagsasanay." });
  }
});

// PATCH /teacher/pdf-drill/:materialId/items  { items: [{id?, band_index, item_order, syllable_pattern, word, image_url, xp_value}] }
// Full replace, since the review UI edits/reorders/deletes freely -- simpler and
// safer than diffing than trying to reconcile individual inserts/updates/deletes.
router.patch('/pdf-drill/:materialId/items', validateUuidParam('materialId'), async (req, res) => {
  try {
    const material = await requireOwnedDrillMaterial(req, res);
    if (!material) return;

    // Replacing item rows cascades their attempt records. A published drill
    // must stay immutable; corrections belong in a new draft material.
    if (material.drill_status === 'published') return res.status(409).json({ error: "Hindi maaaring palitan ang nailathalang pagsasanay. Magpadala ng bagong burador para sa mga pagbabago." });
    if (!Array.isArray(req.body?.items)) return res.status(400).json({ error: "Kailangan ang listahan ng mga tanong sa pagsasanay." });
    const items = req.body.items;
    if (items.length > 250) return res.status(400).json({ error: "Hanggang 250 tanong lamang ang maaaring laman ng pagsasanay." });
    for (const item of items) {
      if (!item || !isBoundedString(item.syllable_pattern, 80, { allowEmpty: false }) || !isBoundedString(item.word, 120, { allowEmpty: false })) {
        return res.status(400).json({ error: "Kailangan ng pantig at salita ang bawat tanong." });
      }
      if (item.image_url && !isBoundedString(item.image_url, 2048)) return res.status(400).json({ error: "Masyadong mahaba ang URL ng larawan." });
      if (item.xp_value != null && (typeof item.xp_value === 'boolean' || !Number.isInteger(Number(item.xp_value)) || Number(item.xp_value) < 1 || Number(item.xp_value) > 100)) {
        return res.status(400).json({ error: "Ang XP ng bawat tanong ay dapat buong bilang mula 1 hanggang 100." });
      }
      if (['band_index', 'item_order'].some((field) => item[field] != null && (typeof item[field] !== 'number' || !Number.isSafeInteger(item[field]) || item[field] < 0 || item[field] > 2147483647))) {
        return res.status(400).json({ error: "Ang pagkakasunod ng mga tanong ay dapat buong bilang na 0 o higit pa." });
      }
    }

    const { error: deleteErr } = await supabaseAdmin.from('pdf_drill_items').delete().eq('pdf_material_id', material.id);
    if (deleteErr) throw deleteErr;

    let saved = [];
    if (items.length > 0) {
      const { data: insertedItems, error: insertErr } = await supabaseAdmin
        .from('pdf_drill_items')
        .insert(
          items.map((item, index) => ({
            pdf_material_id: material.id,
            band_index: item.band_index ?? index,
            item_order: item.item_order ?? index,
            syllable_pattern: item.syllable_pattern,
            word: item.word,
            image_url: item.image_url || null,
            xp_value: item.xp_value == null ? 25 : Number(item.xp_value),
          })),
        )
        .select();
      if (insertErr) throw insertErr;
      saved = insertedItems;
    }

    res.json({ success: true, items: saved });
  } catch (err) {
    console.error('[teacher/pdf-drill save items]', err);
    res.status(500).json({ error: "Hindi maitala ang mga tanong sa pagsasanay." });
  }
});

// POST /teacher/pdf-drill/:materialId/publish
router.post('/pdf-drill/:materialId/publish', validateUuidParam('materialId'), async (req, res) => {
  try {
    const material = await requireOwnedDrillMaterial(req, res);
    if (!material) return;

    const { count, error: countErr } = await supabaseAdmin
      .from('pdf_drill_items')
      .select('id', { count: 'exact', head: true })
      .eq('pdf_material_id', material.id);
    if (countErr) throw countErr;
    if (!count) return res.status(400).json({ error: "Magdagdag ng kahit isang tanong sa pagsasanay bago ilathala." });

    const { error: updateErr } = await supabaseAdmin.from('pdf_materials').update({ drill_status: 'published' }).eq('id', material.id);
    if (updateErr) throw updateErr;

    res.json({ success: true });
  } catch (err) {
    console.error('[teacher/pdf-drill publish]', err);
    res.status(500).json({ error: "Hindi mailathala ang pagsasanay na ito." });
  }
});

module.exports = router;
