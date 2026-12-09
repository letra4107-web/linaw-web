const {validOptionalChildBirthDate}=require('../lib/childBirthDate');
const express = require('express');
const bcrypt = require('bcryptjs');
const { temporaryPassword } = require('../lib/temporaryPassword');
const { supabaseAdmin } = require('../config/supabase');
const { sendMail } = require('../config/mailer');
const { childEnrollmentEmail, passwordResetEmail } = require('../lib/emailTemplates');
const { requireAuth, requireRole } = require('../middleware/auth');
const { buildReadingProfile } = require('../services/readingInsights');
const { loadCompletedContentIds } = require('../services/readingProfileData');
const { createSupabaseAuthorizationService } = require('../services/authorization');
const { isUuid, validateUuidParam, isBoundedString, isGrade } = require('../lib/validation');
const { credentialLimiter } = require('../lib/rateLimiters');
const { safeCredentialStatus } = require('../services/credentialSecurity');
const { createMaterialAccessService } = require('../services/materialAccess');
const { createMessageProfilePhotoService } = require('../services/messageProfilePhotos');
const {normalizeChildName,enrollmentNameKey,childEnrollmentExists,isDuplicateChildEnrollment,duplicateChildMessage}=require('../services/childEnrollment');
const pendingEnrollments=new Set();

const router = express.Router();
router.use(requireAuth, requireRole('parent'));
const authorization = createSupabaseAuthorizationService(supabaseAdmin);
const materialAccess = createMaterialAccessService(supabaseAdmin);

router.get('/message-profile-photos', async (req, res) => {
  try {
    const result = await createMessageProfilePhotoService(supabaseAdmin).load(req.user.id, 'parent');
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(result);
  } catch (error) {
    console.error('[parent/message profile photos]', { code: error?.code });
    res.status(500).json({ error: 'Hindi makuha ang profile photos. Subukan muli.' });
  }
});

// Mirrors mobile's backend/routes/auth.js difficultyFromGrade -- keep these in sync.
const difficultyFromGrade = (gradeLevel) => {
  if (gradeLevel <= 2) return 'Beginner';
  if (gradeLevel <= 4) return 'Intermediate';
  return 'Advanced';
};

const makeStudentUsernameBase = (name) => {
  const parts = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z\s]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  const first = parts[0] || 'bata';
  const last = parts.length > 1 ? parts[parts.length - 1] : first;
  return `${first[0] || 'b'}${last}`.replace(/\s+/g, '');
};

const getAvailableStudentUsername = async (name) => {
  const base = makeStudentUsernameBase(name);
  for (let suffix = 0; suffix < 50; suffix += 1) {
    const candidate = `${base}${suffix === 0 ? '' : suffix + 1}@linawletra.edu.ph`;
    const { data, error } = await supabaseAdmin.from('children').select('id').eq('username', candidate).maybeSingle();
    if (error) throw error;
    if (!data) return candidate;
  }
  return `${base}${Date.now()}@linawletra.edu.ph`;
};

const makeStudentPassword = temporaryPassword;

// Safe status only. Credential columns never leave the server.
router.get('/children/credential-security', async (req, res) => {
  try {
    const { data: children, error: childrenError } = await supabaseAdmin.from('children').select('id').eq('parent_id', req.user.id);
    if (childrenError) throw childrenError;
    const childIds = (children || []).map((child) => child.id);
    if (!childIds.length) return res.json({ children: [] });
    const { data: rows, error } = await supabaseAdmin
      .from('child_credentials')
      .select('child_id, plain_password, password_rotated_at, plaintext_retired_at')
      .in('child_id', childIds);
    if (error) throw error;
    const byChild = new Map((rows || []).map((row) => [row.child_id, row]));
    res.json({ children: childIds.map((childId) => ({ childId, ...safeCredentialStatus(byChild.get(childId)) })) });
  } catch (err) {
    console.error('[parent credential-security]', err);
    res.status(500).json({ error: "Hindi makuha ang katayuan ng seguridad ng password." });
  }
});

// Placement overrides are server-owned. Return the effective level together
// with each child's progress so the parent portal never shows a stale label.
router.get('/children', async (req, res) => {
  try {
    const { data: children, error: childrenError } = await supabaseAdmin
      .from('children')
      .select('id, name, grade_level, username, date_of_birth, profile_revision')
      .eq('parent_id', req.user.id)
      .order('grade_level');
    if (childrenError) throw childrenError;

    const childIds = (children || []).map((child) => child.id);
    if (!childIds.length) return res.json({ children: [] });
    const [{ data: progress, error: progressError }, { data: overrides, error: overrideError }] = await Promise.all([
      supabaseAdmin.from('child_progress').select('child_id, level, xp, streak, activities_completed, accuracy_sum, total_attempts, updated_at').in('child_id', childIds),
      supabaseAdmin.from('student_reading_level_overrides').select('student_id, override_level').in('student_id', childIds).is('revoked_at', null),
    ]);
    if (progressError) throw progressError;
    if (overrideError) throw overrideError;

    const progressByChild = new Map((progress || []).map((row) => [row.child_id, row]));
    const overrideByChild = new Map((overrides || []).map((row) => [row.student_id, row.override_level]));
    res.json({ children: (children || []).map((child) => {
      const saved = progressByChild.get(child.id);
      return {
        ...child,
        level: overrideByChild.get(child.id) || saved?.level || difficultyFromGrade(child.grade_level),
        xp: saved?.xp || 0,
        streak: saved?.streak || 0,
        activities_completed: saved?.activities_completed || 0,
        accuracy_sum: saved?.accuracy_sum || 0,
        total_attempts: saved?.total_attempts || 0,
        progress_updated_at: saved?.updated_at || null,
      };
    }) });
  } catch (err) {
    console.error('[parent children list]', err);
    res.status(500).json({ error: 'Hindi ma-load ang mga account ng anak ngayon.' });
  }
});

router.patch('/children/:id',validateUuidParam('id'),async(req,res)=>{
  try{
    const child=await authorization.parentChild(req.user.id,req.params.id);
    if(!child)return res.status(404).json({error:'Hindi makita ang anak sa account na ito.'});
    const {name,gradeLevel,dateOfBirth,revision}=req.body||{};
    if(typeof name!=='string'||name.trim().length<2||name.trim().length>100||!Number.isInteger(gradeLevel)||gradeLevel<1||gradeLevel>6||!Number.isInteger(revision)||revision<0||!validOptionalChildBirthDate(dateOfBirth))return res.status(400).json({error:'Ilagay ang buong pangalan at baitang. Opsyonal ang birthday; dapat 7 taong gulang pataas kapag nilagyan.'});
    const {data,error}=await supabaseAdmin.rpc('update_parent_child_profile',{p_parent_id:req.user.id,p_child_id:child.id,p_name:name.trim(),p_grade:gradeLevel,p_birth_date:dateOfBirth||null,p_revision:revision});
    if(error){if(error.code==='PT409')return res.status(409).json({error:'Nagbago na ang detalye. I-refresh bago mag-save.'});throw error;}
    return res.json({success:true,child:data});
  }catch(error){console.error('[parent child profile]',{code:error?.code});return res.status(503).json({error:'Hindi na-save ang detalye. Subukan muli.'});}
});

router.get('/enrollment-sections', async (_req,res) => {
  try {
    const result = await supabaseAdmin.from('class_sections').select('id, name, grade_level').eq('is_reading_support',false).order('grade_level').order('name');
    if(result.error)throw result.error;
    return res.json({sections:result.data || []});
  } catch { return res.status(503).json({error:'Hindi makuha ang mga seksyon.'}); }
});

// POST /parent/children  { childName, gradeLevel, sectionId? }
router.post('/children', async (req, res) => {
  let createdAuthUid = null;
  let enrollmentKey=null;
  try {
    const parentId = req.user.id;
    const parentEmail = req.user.email;
    const { childName, gradeLevel, sectionId } = req.body || {};
    const cleanName = normalizeChildName(childName);
    const finalGradeLevel = Number(gradeLevel);

    if (!parentEmail || typeof childName !== 'string' || cleanName.length < 2 || cleanName.length > 100 || !isGrade(gradeLevel)) {
      return res.status(400).json({ error: "Kailangan ang pangalan at baitang mula 1 hanggang 6." });
    }

    if (sectionId) {
      if (!isUuid(sectionId)) return res.status(400).json({error:'Pumili ng wastong seksyon.'});
      const section = await supabaseAdmin.from('class_sections').select('id, grade_level').eq('id',sectionId).maybeSingle();
      if (section.error) throw section.error;
      if (!section.data || section.data.grade_level !== finalGradeLevel) return res.status(400).json({error:'Dapat tumugma ang seksyon sa napiling baitang.'});
    }
    const key=JSON.stringify([parentId,finalGradeLevel,enrollmentNameKey(cleanName)]);
    if(pendingEnrollments.has(key))return res.status(409).json({success:false,code:'ENROLLMENT_IN_PROGRESS',error:'Ini-enroll na ang anak na ito. Hintaying matapos ang kasalukuyang kahilingan.'});
    pendingEnrollments.add(key);enrollmentKey=key;
    if (await childEnrollmentExists(supabaseAdmin,parentId,cleanName,finalGradeLevel)) {
      return res.status(409).json({success:false,code:'STUDENT_ALREADY_EXISTS',message:duplicateChildMessage,error:duplicateChildMessage});
    }

    // Every learner begins with the foundation path. Higher difficulties are
    // earned automatically after completing the previous level.
    const level = 'Beginner';
    const authEmail = await getAvailableStudentUsername(cleanName);
    const password = makeStudentPassword();

    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email: authEmail,
      password,
      user_metadata: { displayName: cleanName, role: 'student', parentId },
      email_confirm: true,
    });
    if (createErr) throw createErr;
    createdAuthUid = created.user.id;

    const { data: childRow, error: childErr } = await supabaseAdmin
      .from('children')
      .insert({
        parent_id: parentId,
        name: cleanName,
        grade_level: finalGradeLevel,
        username: authEmail,
        auth_uid: createdAuthUid,
      })
      .select()
      .single();
    if (childErr) throw childErr;

    const { error: profileErr } = await supabaseAdmin.from('users').upsert({
      id: createdAuthUid,
      name: cleanName,
      email: authEmail,
      role: 'student',
      parent_id: parentId,
      email_verified: true,
    });
    if (profileErr) throw profileErr;

    const { error: progressErr } = await supabaseAdmin.from('child_progress').insert({
      child_id: childRow.id,
      level,
      xp: 0,
      streak: 0,
      completed_words: [],
      total_attempts: 0,
      achievements: [],
      badges: [],
    });
    if (progressErr) throw progressErr;

    const hashedPassword = await bcrypt.hash(password, 12);
    const { error: credentialsErr } = await supabaseAdmin.from('child_credentials').insert({
      child_id: childRow.id,
      username: authEmail,
      hashed_password: hashedPassword,
      plain_password: null,
      password_rotated_at: new Date().toISOString(),
      plaintext_retired_at: new Date().toISOString(),
      sent_at: null,
    });
    if (credentialsErr) throw credentialsErr;

    // Class membership controls the teacher roster.
    if (sectionId) {
      const assigned = await supabaseAdmin.rpc('assign_section_students', { p_section_id: sectionId, p_student_ids: [childRow.id], p_assigned_by: parentId });
      if (assigned.error) throw assigned.error;
    }

    // A sent email is useful, but the on-screen one-time credential is enough
    // to complete enrollment. Do not discard a valid account if SMTP fails.
    let credentialsEmailSent = false;
    await sendMail({
      to: parentEmail,
      subject: `LinawLetra - Login details ni ${cleanName}`,
      html: childEnrollmentEmail({ childName: cleanName, gradeLevel: finalGradeLevel, readingLevel: level, username: authEmail, password }),
      text: `Magandang araw!\n\nNaka-enroll na si ${cleanName} sa LinawLetra (Grade ${finalGradeLevel}, ${level} na reading level).\n\nUsername: ${authEmail}\nPassword: ${password}\n\nItago ang detalyeng ito.`,
    }).then(() => { credentialsEmailSent = true; }).catch((mailError) => console.error('[parent child enrollment email]', { code: mailError?.code }));
    if (credentialsEmailSent) {
      try {
        const receipt = await supabaseAdmin.from('child_credentials').update({ sent_at: new Date().toISOString() }).eq('child_id', childRow.id);
        if (receipt.error) console.error('[parent credential mail receipt]', { code: receipt.error.code });
      } catch { console.error('[parent credential mail receipt]', { code: 'RECEIPT_UNAVAILABLE' }); }
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ success: true, child: childRow, level, username: authEmail, temporaryPassword: password, credentialsEmailSent });
  } catch (err) {
    console.error('[parent/children create]', err);
    if (createdAuthUid) {
      // Every compensation must be attempted even if an earlier service fails.
      // This remains best effort across Auth and PostgREST, not a transaction.
      const cleanupSteps = [
        () => supabaseAdmin.from('children').delete().eq('auth_uid', createdAuthUid),
        () => supabaseAdmin.from('users').delete().eq('id', createdAuthUid),
        () => supabaseAdmin.auth.admin.deleteUser(createdAuthUid),
      ];
      for (const cleanup of cleanupSteps) {
        try {
          const result = await cleanup();
          if (result?.error) console.error('[parent enrollment cleanup]', result.error);
        } catch (cleanupError) {
          console.error('[parent enrollment cleanup]', cleanupError);
        }
      }
    }
    if(isDuplicateChildEnrollment(err))return res.status(409).json({success:false,code:'STUDENT_ALREADY_EXISTS',message:duplicateChildMessage,error:duplicateChildMessage});
    res.status(500).json({ error: 'Hindi na-enroll ang bata.' });
  } finally {
    if(enrollmentKey)pendingEnrollments.delete(enrollmentKey);
  }
});

// POST /parent/children/:id/reading-level
// Kept as a compatibility endpoint for older clients. Reading levels are no
// longer parent-selectable: the student route advances them after completion.
router.post('/children/:id/reading-level', validateUuidParam('id'), async (req, res) => {
  try {
    const { id } = req.params;
    const child = await authorization.parentChild(req.user.id, id);
    if (!child) return res.status(403).json({ error: "Hindi sa iyong anak ang account na ito." });
    return res.status(403).json({ error: 'Awtomatikong naa-unlock ang susunod na level matapos makumpleto ang kasalukuyang modyul at passing score.' });
  } catch (err) {
    console.error('[parent/children/:id/reading-level]', err);
    res.status(500).json({ error: "Hindi mabago ang antas ng pagbasa." });
  }
});

// GET /parent/children/:id/reading-profile
// Same computation as GET /student/reading-profile, scoped to one of this
// parent's own children (ownership re-checked here, not just trusted from
// the URL param).
router.get('/children/:id/reading-profile', validateUuidParam('id'), async (req, res) => {
  try {
    const { id } = req.params;
    const child = await authorization.parentChild(req.user.id, id);
    if (!child) {
      return res.status(404).json({ error: "Hindi makita ang anak sa account ng magulang na ito." });
    }

    const [sessionsResult, confusionsResult, completions] = await Promise.all([
      supabaseAdmin
        .from('pronunciation_practice_sessions')
        .select('id,word,spoken_text,accuracy_percentage,is_correct,duration_seconds,practice_source,created_at')
        .eq('student_id', child.id)
        .order('created_at', { ascending: true })
        .limit(500),
      supabaseAdmin
        .from('phoneme_confusion')
        .select('confusion_key,target_word,source,created_at')
        .eq('student_id', child.id)
        .order('created_at', { ascending: true })
        .limit(1000),
      loadCompletedContentIds(supabaseAdmin, child.id),
    ]);
    if (sessionsResult.error) throw sessionsResult.error;
    if (confusionsResult.error) throw confusionsResult.error;

    const profile = buildReadingProfile({
      sessions: sessionsResult.data || [],
      confusions: confusionsResult.data || [],
      completions: completions.map((content_id) => ({ content_id })),
    });
    res.json({ student: { id: child.id, name: child.name }, profile });
  } catch (err) {
    console.error('[parent/children/:id/reading-profile]', err);
    res.status(500).json({ error: "Hindi magawa ang buod ng kakayahan sa pagbasa." });
  }
});

// Share the student's authoritative progress summary with their own parent.
// The curriculum RPC is also used by the student portal, so module totals and
// completion states stay consistent across both dashboards.
router.get('/children/:id/learning-path', validateUuidParam('id'), async (req, res) => {
  try {
    const child = await authorization.parentChild(req.user.id, req.params.id);
    if (!child) return res.status(404).json({ error: "Hindi makita ang anak sa account ng magulang na ito." });
    const { data, error } = await supabaseAdmin.rpc('get_student_module_path', { p_student_id: child.id });
    if (error) throw error;
    res.json(data);
  } catch (err) {
    console.error('[parent/children/:id/learning-path]', err);
    res.status(500).json({ error: "Hindi makuha ang mga susunod na aralin." });
  }
});

router.get('/children/:id/materials', validateUuidParam('id'), async (req, res) => {
  try {
    const child = await authorization.parentChild(req.user.id, req.params.id);
    if (!child) return res.status(404).json({ error: "Hindi makita ang anak sa account ng magulang na ito." });
    const { data, error } = await supabaseAdmin.from('pdf_assignments')
      .select('id,status,due_date,assigned_at,pdf_materials(id,title,grade_level,level,archived_at)')
      .eq('student_id', child.id).order('assigned_at', { ascending: false });
    if (error) throw error;
    res.json({ assignments: (data || []).filter((assignment) => assignment.pdf_materials && !assignment.pdf_materials.archived_at) });
  } catch (err) {
    console.error('[parent/children/:id/materials]', err);
    res.status(500).json({ error: "Hindi makuha ang mga nakatalagang materyal sa pag-aaral." });
  }
});

router.get('/children/:id/materials/:assignmentId/access-url', validateUuidParam('id'), validateUuidParam('assignmentId'), async (req, res) => {
  try {
    const child = await authorization.parentChild(req.user.id, req.params.id);
    if (!child) return res.status(404).json({ error: "Hindi makita ang anak sa account ng magulang na ito." });
    const { data: assignment, error: assignmentError } = await supabaseAdmin.from('pdf_assignments')
      .select('pdf_material_id').eq('id', req.params.assignmentId).eq('student_id', child.id).maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment) return res.status(404).json({ error: "Hindi nakatalaga sa batang ito ang materyal." });
    const { data: material, error } = await supabaseAdmin.from('pdf_materials')
      .select('id,storage_path,storage_bucket,file_url,legacy_public_url').eq('id', assignment.pdf_material_id).is('archived_at', null).maybeSingle();
    if (error) throw error;
    if (!material) return res.status(404).json({ error: "Hindi makita ang materyal." });
    res.json(await materialAccess.accessUrl(material));
  } catch (err) {
    console.error('[parent/material access-url]', err);
    res.status(500).json({ error: "Hindi mabuksan ang materyal sa pag-aaral na ito." });
  }
});

const STUDENT_ACCESSIBILITY_DEFAULTS = {
  dyslexia_font: true,
  font_size: 'medium',
  high_contrast: false,
  reading_guide: false,
  tts_enabled: true,
};

const loadOwnedChild = (childId, parentId) => authorization.parentChild(parentId, childId);

// GET /parent/children/:id/settings
// student_settings RLS only allows a student's own auth session to read/write
// their row -- there's no parent-facing policy, so this (and the PATCH below)
// go through the service-role client with ownership re-checked via `children`.
router.get('/children/:id/settings', validateUuidParam('id'), async (req, res) => {
  try {
    const child = await loadOwnedChild(req.params.id, req.user.id);
    if (!child) return res.status(404).json({ error: "Hindi makita ang anak sa account ng magulang na ito." });
    if (!child.auth_uid) return res.status(409).json({ error: 'Ang batang ito ay wala pang student login.' });

    const { data, error } = await supabaseAdmin
      .from('student_settings')
      .select('dyslexia_font, font_size, high_contrast, reading_guide, tts_enabled')
      .eq('auth_uid', child.auth_uid)
      .maybeSingle();
    if (error) throw error;
    if (data) return res.json({ settings: { ...STUDENT_ACCESSIBILITY_DEFAULTS, ...data } });

    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from('student_settings')
      .insert({ auth_uid: child.auth_uid, ...STUDENT_ACCESSIBILITY_DEFAULTS })
      .select('dyslexia_font, font_size, high_contrast, reading_guide, tts_enabled')
      .single();
    if (insertErr) throw insertErr;
    res.json({ settings: inserted });
  } catch (err) {
    console.error('[parent/children/:id/settings get]', err);
    res.status(500).json({ error: "Hindi makuha ang mga setting sa madaling paggamit." });
  }
});

// PATCH /parent/children/:id/settings  { dyslexia_font?, font_size?, high_contrast?, reading_guide?, tts_enabled? }
router.patch('/children/:id/settings', validateUuidParam('id'), async (req, res) => {
  try {
    const child = await loadOwnedChild(req.params.id, req.user.id);
    if (!child) return res.status(404).json({ error: "Hindi makita ang anak sa account ng magulang na ito." });
    if (!child.auth_uid) return res.status(409).json({ error: 'Ang batang ito ay wala pang student login.' });

    const patch = {};
    for (const key of Object.keys(STUDENT_ACCESSIBILITY_DEFAULTS)) {
      if (req.body?.[key] !== undefined) patch[key] = req.body[key];
    }
    if (!Object.keys(patch).length) return res.status(400).json({ error: "Walang wastong setting na ibinigay." });
    if (patch.font_size !== undefined && !['small', 'medium', 'large'].includes(patch.font_size)) {
      return res.status(400).json({ error: "Hindi wasto ang laki ng mga letra." });
    }
    for (const key of ['dyslexia_font', 'high_contrast', 'reading_guide', 'tts_enabled']) {
      if (patch[key] !== undefined && typeof patch[key] !== 'boolean') return res.status(400).json({ error: 'Ang setting ay dapat naka-on o naka-off lamang.' });
    }

    const { data, error } = await supabaseAdmin
      .from('student_settings')
      .upsert({ auth_uid: child.auth_uid, ...patch }, { onConflict: 'auth_uid' })
      .select('dyslexia_font, font_size, high_contrast, reading_guide, tts_enabled')
      .single();
    if (error) throw error;
    res.json({ settings: data });
  } catch (err) {
    console.error('[parent/children/:id/settings patch]', err);
    res.status(500).json({ error: "Hindi mabago ang mga setting sa madaling paggamit." });
  }
});

// A parent may rotate, but never retrieve, an existing student password.
router.post('/children/:id/reset-password', validateUuidParam('id'), credentialLimiter, async (req, res) => {
  try {
    const child = await loadOwnedChild(req.params.id, req.user.id);
    if (!child?.auth_uid) return res.status(404).json({ error: "Hindi makita ang account ng bata." });
    const password = makeStudentPassword();
    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(child.auth_uid, { password });
    if (authError) throw authError;

    const now = new Date().toISOString();
    const hashedPassword = await bcrypt.hash(password, 12);
    const { error: credentialError } = await supabaseAdmin.from('child_credentials').upsert({
      child_id: child.id,
      username: child.username,
      hashed_password: hashedPassword,
      plain_password: null,
      password_rotated_at: now,
      plaintext_retired_at: now,
      sent_at: null,
    }, { onConflict: 'child_id' });
    if (credentialError) console.error('[parent child credential metadata]', credentialError);

    let credentialsEmailSent = false;
    if (req.user.email && isBoundedString(req.user.email, 254, { allowEmpty: false })) {
      await sendMail({
        to: req.user.email,
        subject: `LinawLetra — Bagong password ni ${child.name}`,
        html: passwordResetEmail({ childName: child.name, username: child.username, password }),
        text: `Na-reset ang password ni ${child.name}.\n\nUsername: ${child.username}\nTemporary password: ${password}\n\nMag-login at palitan ito. Hindi mai-retrieve ng LinawLetra ang lumang password.`,
      }).then(() => { credentialsEmailSent = true; }).catch((mailError) => console.error('[parent child reset email]', { code: mailError?.code }));
      if (credentialsEmailSent) {
        try {
          const receipt = await supabaseAdmin.from('child_credentials').update({ sent_at: new Date().toISOString() }).eq('child_id', child.id);
          if (receipt.error) console.error('[parent reset mail receipt]', { code: receipt.error.code });
        } catch { console.error('[parent reset mail receipt]', { code: 'RECEIPT_UNAVAILABLE' }); }
      }
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ success: true, username: child.username, temporaryPassword: password, credentialsEmailSent });
  } catch (err) {
    console.error('[parent child reset password]', err);
    res.status(500).json({ error: 'Hindi ma-reset ang student password ngayon.' });
  }
});

module.exports = router;
