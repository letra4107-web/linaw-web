import { DateInput } from '../../components/forms/DateInput';
import { SearchableDropdown } from '../../components/forms/SearchableDropdown';
import { tagalogError } from '../../lib/validationMessages';
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../lib/auth/AuthContext';
import { api } from '../../lib/api';
import { IconLabel } from '../../components/a11y/IconLabel';
import { PdfReadingAssistant } from '../../components/PdfReadingAssistant';
import { PdfDrillReview } from '../../components/teacher/PdfDrillReview';
import { cardStyle, CARD_COLORS } from '../../lib/cardStyle';
import { openAccessUrl } from '../../lib/openAccessUrl';
import { QueryErrorNotice } from '../../components/QueryErrorNotice';
import { validateReadingPdf } from '../../lib/teacher/pdfTools';

interface PdfMaterial {
  id: string;
  title: string;
  file_url: string;
  extracted_text: string | null;
  grade_level: number | null;
  level: string | null;
  drill_status: string | null;
  archived_at: string | null;
  created_at: string;
}

const DRILL_STATUS_LABEL: Record<string, string> = {
  pending_review: 'Kailangan ng review',
  published: 'Nai-publish',
};

const GRADES = [1, 2, 3, 4, 5, 6];

interface RosterChild {
  id: string;
  student_id: string;
  children: { id: string; name: string } | null;
}

interface AssignmentWithAttempts {
  id: string;
  status: string;
  student_id: string;
  children: { name: string } | null;
  pdf_reading_attempts: { accuracy: number; created_at: string }[];
}

const STATUS_LABEL: Record<string, string> = {
  assigned: 'Bago',
  in_progress: 'Ginagawa',
  submitted: 'Ipinasa para sa review',
  reviewed: 'Na-review na',
  needs_review: 'Kailangan ng gabay',
  completed: 'Tapos na',
};

function IconBadge({ icon, brandVar }: { icon: string; brandVar: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl shadow-sm"
      style={{ backgroundColor: `color-mix(in srgb, var(${brandVar}) 22%, white)` }}
    >
      {icon}
    </span>
  );
}

function EditForm({ material, onSaved, onCancel }: { material: PdfMaterial; onSaved: () => void; onCancel: () => void }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(material.title);
  const [gradeLevel, setGradeLevel] = useState(material.grade_level != null ? String(material.grade_level) : '');
  const [level, setLevel] = useState(material.level ?? '');
  const [error, setError] = useState<string | null>(null);
  const changed=title.trim()!==material.title.trim()||gradeLevel!==(material.grade_level!=null?String(material.grade_level):'')||level!==(material.level??'');

  const save = useMutation({meta:{saveFeedback:"Na-save ang materyal."},
    mutationFn: () =>
      api(`/teacher/pdf/${material.id}`, {
        method: 'PATCH',
        auth: true,
        body: { title: title.trim(), gradeLevel: gradeLevel || null, level: level || null },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pdf-materials'] });
      onSaved();
    },
    onError: (err: Error) => setError(tagalogError(err)),
  });

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-white/60 p-4">
      <input
        aria-label="Baguhin ang pamagat ng PDF" maxLength={160} disabled={save.isPending}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Pamagat"
        className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm"
      />
      <div className="grid grid-cols-2 gap-3">
        <SearchableDropdown
          aria-label="Baguhin ang baitang ng PDF" disabled={save.isPending}
          value={gradeLevel}
          onChange={(e) => setGradeLevel(e.target.value)}
          className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm"
        >
          <option value="">Baitang</option>
          {GRADES.map((g) => (
            <option key={g} value={g}>
              Grade {g}
            </option>
          ))}
        </SearchableDropdown>
        <SearchableDropdown
          aria-label="Baguhin ang reading level ng PDF" disabled={save.isPending}
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm"
        >
          <option value="">Reading Level</option>
          <option value="Beginner">Beginner</option>
          <option value="Intermediate">Intermediate</option>
          <option value="Advanced">Advanced</option>
        </SearchableDropdown>
      </div>
      {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {if(changed&&!save.isPending)save.mutate();}}
          disabled={save.isPending || !title.trim() || !changed}
          className="rounded-full bg-[var(--color-primary)] px-4 py-1.5 text-sm text-white disabled:opacity-60"
        >
          {save.isPending ? 'Sine-save...' : 'I-save'}
        </button>
        <button type="button" onClick={onCancel} disabled={save.isPending} className="rounded-full border border-[var(--color-border)] px-4 py-1.5 text-sm">
          Kanselahin
        </button>
      </div>
    </div>
  );
}

export default function PdfReading() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null), uploadGuard = useRef(false), assignGuard = useRef(false);
  const [title, setTitle] = useState('');
  const [gradeLevel, setGradeLevel] = useState('');
  const [level, setLevel] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [monitorId, setMonitorId] = useState<string | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [assignmentDueDate, setAssignmentDueDate] = useState('');
  const [assignmentSuccess, setAssignmentSuccess] = useState<string | null>(null);
  const [uploadMode, setUploadMode] = useState<'plain' | 'drill'>('plain');
  const [view, setView] = useState<'active' | 'archived'>('active');

  const { data: materials, isLoading, error: materialsError, refetch: refetchMaterials } = useQuery({
    queryKey: ['pdf-materials', user?.id],
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('pdf_materials')
        .select('id, title, file_url, extracted_text, grade_level, level, drill_status, archived_at, created_at')
        .eq('teacher_id', user!.id)
        .order('created_at', { ascending: false });
      if (err) throw err;
      return data as PdfMaterial[];
    },
    enabled: Boolean(user),
  });

  const activeMaterials = (materials ?? []).filter((m) => !m.archived_at);
  const archivedMaterials = (materials ?? []).filter((m) => m.archived_at);
  const visibleMaterials = view === 'active' ? activeMaterials : archivedMaterials;

  const { data: monitorAssignments, isLoading: monitorLoading, error: monitorError, refetch: refetchMonitor } = useQuery({
    queryKey: ['pdf-monitor', user?.id, monitorId],
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('pdf_assignments')
        .select('id, status, student_id, children(name), pdf_reading_attempts(accuracy, created_at)')
        .eq('pdf_material_id', monitorId!);
      if (err) throw err;
      return data as unknown as AssignmentWithAttempts[];
    },
    enabled: Boolean(monitorId),
  });

  const { data: roster, isLoading: rosterLoading, error: rosterError, refetch: refetchRoster } = useQuery({
    queryKey: ['teacher-pdf-roster', user?.id],
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('teacher_student_links')
        .select('id, student_id, children(id, name)').eq('teacher_id', user!.id);
      if (err) throw err;
      return data as unknown as RosterChild[];
    },
    enabled: Boolean(user),
  });

  const upload = useMutation({meta:{saveFeedback:"Na-upload ang materyal."},
    mutationFn: async () => {
      if (!file) throw new Error('Pumili ng PDF file.');
      if (!title.trim()) throw new Error("Kailangan ang pamagat.");
      await validateReadingPdf(file);

      const {
        data: { session },
      } = await supabase.auth.getSession();

      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', title.trim());
      if (gradeLevel) formData.append('gradeLevel', gradeLevel);
      if (level) formData.append('level', level);

      const endpoint = uploadMode === 'drill' ? '/teacher/pdf-drill' : '/teacher/pdf';
      const res = await fetch(`${import.meta.env.VITE_API_URL}${endpoint}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session?.access_token}` },
        body: formData,
      });
      const payload = await res.json().catch(() => { throw new Error('Hindi makausap ang PDF service. Subukan muli.'); });
      if (!res.ok) throw new Error(payload.error || 'Hindi na-upload ang PDF.');
      if (!payload?.material?.id) throw new Error('Hindi makumpirma ang upload. I-refresh ang listahan bago subukang muli.');
      return payload as { material: { id: string } };
    },
    onSuccess: (payload) => {
      setTitle('');
      setGradeLevel('');
      setLevel('');
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['pdf-materials'] });
      void queryClient.invalidateQueries({ queryKey: ['teacher-materials-count'] });
      if (uploadMode === 'drill' && payload?.material?.id) setReviewingId(payload.material.id);
    },
    onError: (err: Error) => setError(tagalogError(err)),
    onSettled: () => { uploadGuard.current = false; },
  });

  const assign = useMutation({meta:{saveFeedback:"Na-assign ang materyal sa mag-aaral."},
    mutationFn: async ({ materialId, studentId, dueDate }: { materialId: string; studentId: string; dueDate: string; studentName: string }) => {
      const { error: err } = await supabase.from('pdf_assignments').insert({
        pdf_material_id: materialId,
        student_id: studentId,
        assigned_by: user!.id,
        due_date: dueDate || null,
      });
      if (err) throw err;
    },
    onSuccess: (_, variables) => { setError(null); setAssigningId(null); setAssignmentDueDate(''); setAssignmentSuccess(`Na-assign na ang PDF kay ${variables.studentName}. Maaari mo nang subaybayan ang progreso nito sa materyal.`); void queryClient.invalidateQueries({ queryKey: ['pdf-monitor'] }); void queryClient.invalidateQueries({ queryKey: ['teacher-pending-assignments'] }); void queryClient.invalidateQueries({ queryKey: ['teacher-student-detail-assignments'] }); },
    onError: () => setError('Hindi na-assign ang PDF. Suriin ang koneksyon at subukan muli.'),
    onSettled: () => { assignGuard.current = false; },
  });

  const archive = useMutation({meta:{saveFeedback:"Na-archive ang materyal."},
    mutationFn: (materialId: string) => api(`/teacher/pdf/${materialId}/archive`, { method: 'POST', auth: true }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pdf-materials'] }),
    onError: (err: Error) => setError(tagalogError(err)),
  });

  const unarchive = useMutation({meta:{saveFeedback:"Na-restore ang materyal."},
    mutationFn: (materialId: string) => api(`/teacher/pdf/${materialId}/unarchive`, { method: 'POST', auth: true }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pdf-materials'] }),
    onError: (err: Error) => setError(tagalogError(err)),
  });

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex items-center gap-3">
        <IconBadge icon="📄" brandVar="--color-brand-teal" />
        <div>
          <h1 className="text-2xl font-bold">Pagbasa ng PDF</h1>
          <p className="text-[var(--color-text-muted)]">Mag-upload ng PDF at i-assign sa mga mag-aaral para sa gabay na pagbasa.</p>
        </div>
      </div>

      {assignmentSuccess && <div role="status" aria-live="polite" className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[var(--color-success)]/30 bg-[var(--color-success-soft)] p-4 text-[var(--color-success)]"><p className="font-bold">{assignmentSuccess}</p><button type="button" onClick={() => setAssignmentSuccess(null)} className="min-h-10 rounded-full border border-current px-3 text-sm font-bold">Isara</button></div>}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!uploadGuard.current) { uploadGuard.current = true; setError(null); upload.mutate(); }
        }}
        className="flex min-w-0 flex-col gap-4 rounded-3xl border p-5 shadow-card sm:p-6"
        style={cardStyle('--color-brand-teal', 8, 30)}
      >
        <div><h2 className="text-xl font-bold">Mag-upload at Gumawa ng Assignment</h2><p className="text-sm text-[var(--color-text-muted)]">Ihanda ang materyal at reading level bago i-assign.</p></div>

        <div className="flex gap-1 rounded-full border border-white/70 bg-white/70 p-1">
          <button
            type="button"
            disabled={upload.isPending}
            onClick={() => setUploadMode('plain')}
            className={`flex-1 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              uploadMode === 'plain' ? 'bg-[var(--color-primary)] text-white shadow-sm' : 'hover:bg-white'
            }`}
          >
            <IconLabel icon="📖" label="Karaniwang PDF" />
          </button>
          <button
            type="button"
            disabled={upload.isPending}
            onClick={() => setUploadMode('drill')}
            className={`flex-1 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              uploadMode === 'drill' ? 'bg-[var(--color-primary)] text-white shadow-sm' : 'hover:bg-white'
            }`}
          >
            <IconLabel icon="🔤" label="Pagsasanay sa Pantig" />
          </button>
        </div>
        {uploadMode === 'drill' && (
          <p className="rounded-lg bg-white/60 px-4 py-2.5 text-sm text-[var(--color-text-muted)]">
            Awtomatikong hahatiin ang PDF sa mga pantig at salita (3-column na format: pantig | salita | larawan). Susuriin mo pa ito
            bago i-publish.
          </p>
        )}
        <input
          aria-label="Pamagat ng PDF" maxLength={160} disabled={upload.isPending}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Pamagat"
          required
          className="min-h-12 w-full rounded-2xl border border-[var(--color-border)] bg-white/80 px-4"
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SearchableDropdown
            aria-label="Baitang ng PDF" disabled={upload.isPending}
            value={gradeLevel}
            onChange={(e) => setGradeLevel(e.target.value)}
            className="min-h-12 min-w-0 rounded-2xl border border-[var(--color-border)] bg-white/80 px-4"
          >
            <option value="">Baitang</option>
            {GRADES.map((g) => (
              <option key={g} value={g}>
                Grade {g}
              </option>
            ))}
          </SearchableDropdown>
          <SearchableDropdown
            aria-label="Reading Level ng PDF" disabled={upload.isPending}
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="min-h-12 min-w-0 rounded-2xl border border-[var(--color-border)] bg-white/80 px-4"
          >
            <option value="">Reading Level</option>
            <option value="Beginner">Beginner</option>
            <option value="Intermediate">Intermediate</option>
            <option value="Advanced">Advanced</option>
          </SearchableDropdown>
        </div>
        <input
          ref={fileInput} aria-label="Pumili ng PDF" disabled={upload.isPending}
          type="file"
          accept="application/pdf"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="min-h-12 w-full min-w-0 rounded-2xl border border-[var(--color-border)] bg-white/80 px-4 py-2"
        />
        <small>PDF lamang, hanggang 15 MB.</small>
        {error && <p role="alert" className="text-sm text-[var(--color-danger)]">{error}</p>}
        <button
          type="submit"
          disabled={upload.isPending}
          className="inline-flex min-h-12 items-center self-start rounded-2xl bg-[var(--color-primary)] px-6 font-bold text-white shadow-card transition-all hover:-translate-y-0.5 hover:bg-[var(--color-primary-hover)] hover:shadow-raised active:scale-95 disabled:translate-y-0 disabled:opacity-60"
        >
          {upload.isPending ? 'Ina-upload...' : 'I-upload'}
        </button>
      </form>

      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Mga PDF</h2>
          <div className="flex gap-1 rounded-full border border-[var(--color-border)] p-1">
            <button
              type="button"
              onClick={() => setView('active')}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                view === 'active' ? 'bg-[var(--color-primary)] text-white' : 'hover:bg-[var(--color-surface)]'
              }`}
            >
              Aktibo ({activeMaterials.length})
            </button>
            <button
              type="button"
              onClick={() => setView('archived')}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                view === 'archived' ? 'bg-[var(--color-primary)] text-white' : 'hover:bg-[var(--color-surface)]'
              }`}
            >
              <IconLabel icon="🗄️" label={`Naka-archive (${archivedMaterials.length})`} />
            </button>
          </div>
        </div>

        {isLoading && <p>Naglo-load...</p>}
        <QueryErrorNotice error={materialsError} onRetry={() => void refetchMaterials()} message="Hindi ma-load ang PDF Library. Subukan muli." />
        {!isLoading && !materialsError && visibleMaterials.length === 0 && (
          <p className="rounded-2xl border border-dashed border-[var(--color-border)] p-8 text-center text-[var(--color-text-muted)]">
            {view === 'active' ? 'Wala ka pang na-upload na PDF.' : 'Walang naka-archive na PDF.'}
          </p>
        )}

        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
          {visibleMaterials.map((m, i) => (
            <div
              key={m.id}
              className="flex min-w-0 flex-col gap-3 rounded-3xl border p-5 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-raised"
              style={cardStyle(CARD_COLORS[i % CARD_COLORS.length], 10, 35)}
            >
              <div className="flex items-start gap-3">
                <IconBadge icon={m.drill_status ? '🔤' : '📄'} brandVar={CARD_COLORS[i % CARD_COLORS.length]} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold">{m.title}</p>
                    {m.archived_at && (
                      <span className="rounded-full bg-white/70 px-2.5 py-0.5 text-xs font-semibold text-[var(--color-text-muted)]">
                        <IconLabel icon="🗄️" label="Naka-archive" />
                      </span>
                    )}
                    {m.drill_status && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          m.drill_status === 'published'
                            ? 'bg-[var(--color-success-soft)] text-[var(--color-success)]'
                            : 'bg-[var(--color-danger-soft)] text-[var(--color-danger)]'
                        }`}
                      >
                        {DRILL_STATUS_LABEL[m.drill_status] ?? m.drill_status}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-[var(--color-text-muted)]">
                    Grade {m.grade_level ?? '-'} · {m.level ?? 'Walang level'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openAccessUrl(`/teacher/pdf/${m.id}/access-url`).catch((err: Error) => setError(tagalogError(err)))}
                  className="rounded-full border border-white/70 bg-white/60 px-3 py-1 text-sm hover:border-[var(--color-primary)]"
                >
                  <IconLabel icon="📄" label="Raw PDF" />
                </button>
                {m.drill_status ? (
                  <button
                    type="button"
                    onClick={() => setReviewingId(reviewingId === m.id ? null : m.id)}
                    className="rounded-full border border-white/70 bg-white/60 px-3 py-1 text-sm hover:border-[var(--color-primary)]"
                  >
                    <IconLabel icon="🔎" label="I-review" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPreviewId(previewId === m.id ? null : m.id)}
                    className="rounded-full border border-white/70 bg-white/60 px-3 py-1 text-sm hover:border-[var(--color-primary)]"
                  >
                    <IconLabel icon="👁️" label="I-preview" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMonitorId(monitorId === m.id ? null : m.id)}
                  className="rounded-full border border-white/70 bg-white/60 px-3 py-1 text-sm hover:border-[var(--color-primary)]"
                >
                  <IconLabel icon="📈" label="Monitor" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingId(editingId === m.id ? null : m.id)}
                  className="rounded-full border border-white/70 bg-white/60 px-3 py-1 text-sm hover:border-[var(--color-primary)]"
                >
                  <IconLabel icon="✏️" label="I-edit" />
                </button>
                {m.archived_at ? (
                  <button
                    type="button"
                    onClick={() => unarchive.mutate(m.id)}
                    disabled={unarchive.isPending}
                    className="rounded-full border border-white/70 bg-white/60 px-3 py-1 text-sm hover:border-[var(--color-primary)] disabled:opacity-60"
                  >
                    <IconLabel icon="♻️" label="I-unarchive" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => archive.mutate(m.id)}
                    disabled={archive.isPending}
                    className="rounded-full border border-white/70 bg-white/60 px-3 py-1 text-sm text-[var(--color-danger)] hover:border-[var(--color-danger)] disabled:opacity-60"
                  >
                    <IconLabel icon="🗄️" label="I-archive" />
                  </button>
                )}
                {!m.archived_at && (
                  <button
                    type="button"
                    onClick={() => setAssigningId(assigningId === m.id ? null : m.id)}
                    className="rounded-full bg-[var(--color-primary)] px-3 py-1 text-sm text-white"
                  >
                    <IconLabel icon="📮" label="I-assign" />
                  </button>
                )}
              </div>

              {editingId === m.id && (
                <EditForm material={m} onSaved={() => setEditingId(value => value === m.id ? null : value)} onCancel={() => setEditingId(null)} />
              )}
              {previewId === m.id && (
                <div className="rounded-xl bg-white/60 p-4">
                  <PdfReadingAssistant material={m} mode="preview" />
                </div>
              )}
              {reviewingId === m.id && (
                <div className="rounded-xl bg-white/60 p-4">
                  <PdfDrillReview materialId={m.id} onPublished={() => setReviewingId(null)} />
                </div>
              )}
              {monitorId === m.id && (
                <div className="rounded-xl bg-white/60 p-4">
                  <h3 className="mb-2 font-medium">Progreso ng Mag-aaral</h3>
                  {monitorLoading && <p role="status">Kinukuha ang progreso…</p>}
                  <QueryErrorNotice error={monitorError} onRetry={() => void refetchMonitor()} message="Hindi makuha ang assignment progress." />
                  <ul className="flex flex-col gap-2">
                    {(monitorAssignments ?? []).map((a) => {
                      const best = a.pdf_reading_attempts.reduce((max, at) => Math.max(max, at.accuracy), 0);
                      return (
                        <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/55 px-3 py-2 text-sm">
                          <span>{a.children?.name ?? 'Mag-aaral'}</span>
                          <span className="text-[var(--color-text-muted)]">
                            {STATUS_LABEL[a.status] ?? a.status} · {a.pdf_reading_attempts.length > 0 ? `Best: ${best}%` : 'Wala pang attempt'}
                          </span>
                        </li>
                      );
                    })}
                    {!monitorLoading && !monitorError && (monitorAssignments ?? []).length === 0 && (
                      <li className="text-sm text-[var(--color-text-muted)]">Wala pang naka-assign dito.</li>
                    )}
                  </ul>
                </div>
              )}
              {assigningId === m.id && (
                <ul className="flex flex-wrap gap-2 rounded-xl bg-white/60 p-4">
                  <li className="w-full">
                    <label className="flex max-w-xs flex-col gap-1 text-sm font-medium">
                      Takdang araw <span className="font-normal text-[var(--color-text-muted)]">(optional)</span>
                      <DateInput type="date" value={assignmentDueDate} onChange={(event) => setAssignmentDueDate(event.target.value)} className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-2" />
                    </label>
                    <p className="mt-1 text-xs text-[var(--color-text-muted)]">Kapag may takdang araw, lalabas ito sa Mga Deadline ng mag-aaral.</p>
                  </li>
                  {(roster ?? []).map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => { if (!assignGuard.current) { assignGuard.current = true; setError(null); assign.mutate({ materialId: m.id, studentId: r.student_id, dueDate: assignmentDueDate, studentName: r.children?.name ?? 'mag-aaral' }); } }}
                        disabled={assign.isPending}
                        className="rounded-full border border-white/70 bg-white px-3 py-1 text-sm hover:border-[var(--color-primary)]"
                      >
                        {r.children?.name ?? 'Mag-aaral'}
                      </button>
                    </li>
                  ))}
                  {rosterLoading && <li role="status">Kinukuha ang mga mag-aaral…</li>}
                  {rosterError && <li><QueryErrorNotice error={rosterError} onRetry={() => void refetchRoster()} message="Hindi makuha ang mga mag-aaral." /></li>}
                  {!rosterLoading && !rosterError && (roster ?? []).length === 0 && (
                    <li className="text-sm text-[var(--color-text-muted)]">Walang mag-aaral sa listahan mo. Pumunta sa "Mag-aaral Ko" muna.</li>
                  )}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
