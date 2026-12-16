import { syllabifyText } from '../lib/practiceSyllables';
import { readingFeedbackMessage } from '../lib/feedbackMessages';
import { useStudentReadingProfile } from '../lib/useStudentReadingProfile';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { assessSpeech, isSpeechRecognitionSupported, listenOnce, normalizeForCompare, recognitionOptionsForText, type RecognitionHandle } from '../lib/speech';
import { TTSButton } from './a11y/TTSButton';
import { SlowTTSButton } from './a11y/SlowTTSButton';
import { IconLabel } from './a11y/IconLabel';
import { cardStyle } from '../lib/cardStyle';
import { PronunciationFeedback } from './PronunciationFeedback';

interface PdfMaterialLike { id: string; title: string; extracted_text: string | null; preview_words?: string[]; estimated_minutes?: number | null; chunk_size?: number | null; }
interface Props { material: PdfMaterialLike; assignmentId?: string; mode: 'student' | 'preview'; onAttemptRecorded?: (accuracy: number) => void; }
const FONT_SIZES = ['text-lg', 'text-xl', 'text-2xl', 'text-3xl'];
const FONT_SIZE_LABELS = ['S', 'M', 'L', 'XL'];

function splitChunks(text: string, size: number) {
  const sentences = text.replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];
  return sentences.reduce<string[]>((all, _, index) => {
    if (index % size === 0) all.push(sentences.slice(index, index + size).join(' ').trim());
    return all;
  }, []).filter(Boolean);
}

// Our upload-ready stories include a teacher-only cover page. pdf-parse
// extracts that cover together with the story, so remove it before students
// begin the one-sentence reading routine. Ordinary teacher PDFs are unchanged.
function studentStoryText(raw: string) {
  return raw.replace(/^[\s\S]*?Ako Naman[.”"]*\s*/i, '');
}

export function PdfReadingAssistant({ material, assignmentId, mode, onAttemptRecorded }: Props) {
  const { data: studentProfile } = useStudentReadingProfile(mode === 'student');
  const [fontSizeIndex, setFontSizeIndex] = useState(1);
  const [wideSpacing, setWideSpacing] = useState(false);
  const [chunkIndex, setChunkIndex] = useState(0);
  const [completed, setCompleted] = useState<Set<number>>(new Set());
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState('');
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [feedbackAttempt, setFeedbackAttempt] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const stopRef = useRef<RecognitionHandle | null>(null);
  const text = studentStoryText(material.extracted_text?.trim() || '');
  const chunks = useMemo(() => splitChunks(text, Math.min(3, Math.max(1, material.chunk_size || 1))), [text, material.chunk_size]);
  const current = chunks[chunkIndex] || '';
  const matched = useMemo(() => new Set(normalizeForCompare(transcript).split(' ').filter(Boolean)), [transcript]);
  const completedCount = completed.size;
  const progressPercent = chunks.length ? Math.round((completedCount / chunks.length) * 100) : 0;

  useEffect(() => () => stopRef.current?.cancel(), []);
  useEffect(() => {
    if (mode !== 'student' || !assignmentId || !chunks.length) return;
    void (async () => {
      try {
        const reading = await api<{ status: string; completedChunkIndexes: number[] }>(`/student/pdf-reading/${assignmentId}`, { auth: true });
        setSubmitted(['submitted', 'reviewed', 'completed'].includes(reading.status));
        const done = new Set(reading.completedChunkIndexes.filter(Number.isInteger));
        setCompleted(done);
        const next = chunks.findIndex((_, index) => !done.has(index)); if (next >= 0) setChunkIndex(next);
      } catch {
        setError('Hindi ma-load ang dating progreso. Subukan muli.');
      }
    })();
  }, [assignmentId, chunks, mode]);

  const saveAttempt = async (spoken: string, confidence: number) => {
    if (!assignmentId) return;
    const assessment = assessSpeech(current, spoken, confidence);
    if (assessment.outcome === 'retry') { setError(assessment.message); return; }
    const result = await api<{ accuracy: number }>('/student/pdf-reading/attempt', {
      method: 'POST', auth: true, body: { assignmentId, chunkIndex, transcript: spoken },
    });
    const allChunksDone=completed.has(chunkIndex)||completed.size+1>=chunks.length;
    setCompleted((old) => new Set(old).add(chunkIndex)); setTranscript(spoken); setAccuracy(result.accuracy); setFeedbackMessage(readingFeedbackMessage(result.accuracy,{gradeLevel:studentProfile?.grade_level,correct:result.accuracy>=75,completed:allChunksDone})); setFeedbackAttempt((attempt) => attempt + 1); onAttemptRecorded?.(result.accuracy);
  };
  const read = () => {
    if (listening || submitted) return;
    if (!isSpeechRecognitionSupported()) { setError('Hindi suportado ng browser mo ang speech recognition. Subukan sa Chrome.'); return; }
    setError(null); setListening(true);
    stopRef.current = listenOnce('fil-PH', async ({ transcript, confidence }) => { setListening(false); try { await saveAttempt(transcript, confidence); } catch { setError('Hindi na-save ang bahaging ito. Subukan muli.'); } }, (message) => { setListening(false); setError(message); }, recognitionOptionsForText(current));
  };
  const move = (next: number) => { stopRef.current?.cancel(); stopRef.current = null; setListening(false); setChunkIndex(next); setAccuracy(null); setFeedbackMessage(''); setTranscript(''); setError(null); };
  const submit = async () => {
    if (!assignmentId || completed.size < chunks.length) return;
    try { await api(`/student/pdf-reading/${assignmentId}/submit`, { method: 'POST', auth: true }); setSubmitted(true); }
    catch { setError('Hindi maipasa ngayon. Subukan muli.'); }
  };

  if (!text) return <p className="rounded-xl border p-6 text-center text-[var(--color-text-muted)]" style={cardStyle('--color-brand-coral')}>Walang na-extract na teksto mula sa PDF na ito.</p>;
  return <section aria-label={`Gabay sa pagbasa: ${material.title}`} className="mx-auto flex w-full max-w-4xl flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3" style={cardStyle('--color-brand-lavender', 8, 25)}>
      <div><p className="font-bold">Handa na tayong magbasa!</p><p className="text-sm text-[var(--color-text-muted)]">Bahagi {chunkIndex + 1} ng {chunks.length}{material.estimated_minutes ? ` · ${material.estimated_minutes} minuto` : ''}</p></div>
      <div className="flex items-center gap-1 rounded-full border border-white/70 bg-white/70 p-1"><button type="button" onClick={() => setFontSizeIndex((i) => Math.max(0, i - 1))} disabled={fontSizeIndex === 0} className="h-8 w-8 rounded-full disabled:opacity-30">A−</button><span className="w-7 text-center text-xs">{FONT_SIZE_LABELS[fontSizeIndex]}</span><button type="button" onClick={() => setFontSizeIndex((i) => Math.min(3, i + 1))} disabled={fontSizeIndex === 3} className="h-8 w-8 rounded-full disabled:opacity-30">A+</button></div>
      <button type="button" onClick={() => setWideSpacing((value) => !value)} className="rounded-full border border-white/70 bg-white/70 px-3 py-2 text-sm"><IconLabel icon="↔️" label={wideSpacing ? 'Normal na Spacing' : 'Mas Malawak na Spacing'} /></button>
    </div>
    <div className="rounded-2xl border bg-white/60 p-4 shadow-sm" style={cardStyle('--color-brand-lavender', 6, 24)}>
      <div className="mb-2 flex items-center justify-between gap-3 text-sm font-bold"><span>Iyong progreso</span><span className="text-[var(--color-text-muted)]">{completedCount} sa {chunks.length} bahagi</span></div>
      <div className="h-2.5 overflow-hidden rounded-full bg-white" role="progressbar" aria-label="Progreso sa gabay na pagbasa" aria-valuemin={0} aria-valuemax={chunks.length} aria-valuenow={completedCount}><div className="h-full rounded-full bg-[var(--color-success)] transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${progressPercent}%` }} /></div>
    </div>
    {material.preview_words?.length ? <div className="rounded-2xl border p-4" style={cardStyle('--color-brand-sun', 4, 18)}><p className="mb-2 font-bold">Mga salitang paghahandaan</p><div className="flex flex-wrap gap-2">{material.preview_words.slice(0, 5).map((word) => <span key={word} className="rounded-full bg-white px-3 py-1 text-sm font-semibold">{word}</span>)}</div></div> : null}
    <div className="rounded-3xl border-2 border-[var(--color-primary)]/20 bg-[var(--color-surface)] p-7 shadow-raised sm:p-9"><div className="mb-5 flex items-center justify-between gap-3"><span className="rounded-full bg-[var(--color-primary-soft)] px-3 py-1 text-xs font-bold text-[var(--color-primary)]">Bahagi {chunkIndex + 1}</span><p className="text-sm font-bold text-[var(--color-primary)]">Basahin nang dahan-dahan</p></div><p className={`${FONT_SIZES[fontSizeIndex]} ${wideSpacing ? 'tracking-wide' : ''} font-medium`} style={{ lineHeight: wideSpacing ? 2.2 : 1.9, wordSpacing: wideSpacing ? '0.25em' : undefined }}>{current.split(/(\s+)/).map((part, index) => <span key={`${part}-${index}`} className={matched.has(normalizeForCompare(part)) ? 'rounded-lg bg-[var(--color-success-soft)] px-0.5 font-semibold text-[var(--color-success)]' : ''}>{syllabifyText(part)}</span>)}</p></div>
    <div className="flex flex-wrap justify-center gap-3"><TTSButton text={current} mode="normal" className="rounded-full border bg-white px-5 py-3 text-sm font-bold" /><SlowTTSButton text={current} />{mode === 'student' && <button type="button" onClick={listening ? () => stopRef.current?.() : read} disabled={submitted} className="rounded-full bg-[var(--color-primary)] px-6 py-3 text-sm font-bold text-white disabled:opacity-60"><IconLabel icon="🎙️" label={listening ? 'Itigil' : 'Ako Naman'} /></button>}</div>
    <p className="text-center text-sm text-[var(--color-text-muted)]">Pakinggan muna, saka basahin ang bahaging ito. Okay lang ang mag-retry.</p>
    {accuracy !== null && <PronunciationFeedback key={feedbackAttempt} correct={accuracy >= 75} message={feedbackMessage} accuracy={accuracy} transcript={transcript} word={current} attemptId={feedbackAttempt} autoPlay={mode === 'student'} />}
    {error && <p role="alert" className="rounded-xl bg-[var(--color-danger-soft)] px-4 py-3 text-center text-sm text-[var(--color-danger)]">{error}</p>}
    <div className="flex items-center justify-between gap-3"><button type="button" onClick={() => move(Math.max(0, chunkIndex - 1))} disabled={chunkIndex === 0} className="rounded-full border px-4 py-2 disabled:opacity-40">← Bumalik</button>{chunkIndex < chunks.length - 1 ? <button type="button" onClick={() => move(chunkIndex + 1)} disabled={mode === 'student' && !completed.has(chunkIndex)} className="rounded-full bg-[var(--color-primary)] px-5 py-2 font-bold text-white disabled:opacity-40">Susunod →</button> : mode === 'preview' ? <span role="status" className="text-sm font-bold text-[var(--color-primary)]">Tapos na ang preview</span> : submitted ? <span className="font-bold text-[var(--color-success)]">Naipasa na sa guro ✓</span> : <button type="button" onClick={submit} disabled={mode === 'student' && completed.size < chunks.length} className="rounded-full bg-[var(--color-success)] px-5 py-2 font-bold text-white disabled:opacity-40">Ipasa sa Guro</button>}</div>
  </section>;
}
