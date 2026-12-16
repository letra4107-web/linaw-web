import { tagalogError } from '../lib/validationMessages';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../lib/auth/AuthContext';
import { api } from '../lib/api';
import { getOrCreateWordOfDay, MAX_ATTEMPTS, type WordOfDayLog } from '../lib/wordOfDay';
import { assessSpeech, isSpeechRecognitionSupported, listenOnce } from '../lib/speech';
import { getSyllableParts } from '../lib/practiceSyllables';
import { groupSyllables } from '../lib/groupSyllables';
import { readingFeedbackMessage } from '../lib/feedbackMessages';
import { PronunciationFeedback } from './PronunciationFeedback';
import { BadgeUnlockToast } from './BadgeUnlockToast';
import { BookOpen, Flame, Mic, Volume2 } from 'lucide-react';
import { useReadingSequence } from '../lib/useReadingSequence';
import { WordMeaning } from './student/WordMeaning';

interface WordOfDayCardProps {
  streak?: number;
  onStatusChange?: (status: DailyWordStatus) => void;
}

export interface DailyWordStatus {
  available: boolean;
  listened: boolean;
  read: boolean;
  completed: boolean;
}

interface PendingAttempt { logId: string; attempts: number; transcript: string }

export function WordOfDayCard({ streak = 0, onStatusChange }: WordOfDayCardProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [listening, setListening] = useState(false);
  const [lastHeard, setLastHeard] = useState('');
  const [wasWrongAttempt, setWasWrongAttempt] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState('');
  // Only true once an attempt has actually been submitted in this page session -- keeps the
  // "done" banner from re-speaking/re-confetti-ing a result the student already heard, on a
  // plain page refresh that lands on an already-completed word.
  const [justAnswered, setJustAnswered] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justAwardedXp, setJustAwardedXp] = useState<number | null>(null);
  const [newlyUnlockedBadges, setNewlyUnlockedBadges] = useState<string[]>([]);
  const reading = useReadingSequence();
  const speechStatus = reading.stage === 'idle' ? 'idle' : reading.stage === 'loading' ? 'loading' : 'speaking';
  const stopRecognitionRef = useRef<() => void>(() => {});
  const wordBoardRef = useRef<HTMLDivElement>(null);
  const [steps, setSteps] = useState({ id: '', listened: false, read: false });
  const [saving, setSaving] = useState(false);
  const [pendingAttempt, setPendingAttempt] = useState<PendingAttempt | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    return () => {
      stopRecognitionRef.current();
    };
  }, []);

  const { data: child, isPending: childPending, error: childError, refetch: refetchChild } = useQuery({
    queryKey: ['student-self', user?.id],
    queryFn: async () => {
      const { data, error: err } = await supabase.from('children').select('id, grade_level').eq('auth_uid', user!.id).maybeSingle();
      if (err) throw err;
      return data as { id: string; grade_level: number } | null;
    },
    enabled: Boolean(user),
  });

  const { data: path, isPending: pathPending, error: pathError, refetch: refetchPath } = useQuery({
    queryKey: ['student-learn-path'],
    queryFn: () => api<{ effective_level: string }>('/student/learn/path', { auth: true }),
    enabled: Boolean(user),
  });

  const { data: wordOfDay, isLoading, error: wordError, refetch: refetchWord } = useQuery({
    queryKey: ['word-of-day', child?.id, path?.effective_level],
    queryFn: () => getOrCreateWordOfDay(child!.id, path!.effective_level || 'Beginner'),
    enabled: Boolean(child?.id) && Boolean(path?.effective_level),
  });

  const attemptsUsed = wordOfDay?.attempts ?? 0;
  const isDone = Boolean(wordOfDay?.completed_at);
  const listened = steps.id === wordOfDay?.id && steps.listened;
  const read = steps.id === wordOfDay?.id && steps.read;
  useEffect(() => {
    onStatusChange?.({ available: Boolean(wordOfDay), listened, read, completed: isDone });
  }, [onStatusChange, wordOfDay, listened, read, isDone]);
  // Stable fallback for a page load that lands on an already-completed word (no local
  // attempt just happened to pick a message) -- memoized so it doesn't re-roll on re-render.
  const fallbackDoneMessage = useMemo(
    () => (readingFeedbackMessage(wordOfDay?.accuracy ?? (wordOfDay?.correct ? 100 : 0), { gradeLevel: child?.grade_level, difficulty: path?.effective_level, correct: wordOfDay?.correct === true, completed: true })),
    [child?.grade_level, path?.effective_level, wordOfDay?.correct, wordOfDay?.accuracy],
  );
  const canTry = wordOfDay && !isDone && attemptsUsed < MAX_ATTEMPTS && isSpeechRecognitionSupported();

  const stopSpeech = () => {
    reading.stop();
  };

  const playWord = async () => {
    if (!wordOfDay) return;
    if (speechStatus !== 'idle') {
      stopSpeech();
      return;
    }
    setError(null);
    await reading.play(wordOfDay.word, {onDone:()=>{
        setSteps(previous => ({ id: wordOfDay.id, listened: true, read: previous.id === wordOfDay.id && previous.read }));
    }});
  };

  const submitAttempt = async (attempt: PendingAttempt) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSaving(true);
    setPendingAttempt(attempt);
    setError(null);
    try {
      const res = await api<{
        xpAwarded: number;
        originalXpAwarded?: number;
        accuracy: number;
        isFinal: boolean;
        correct: boolean | null;
        newlyUnlockedBadges?: string[];
      }>('/student/word-of-day/attempt', { method: 'POST', auth: true, body: attempt });
      // Advance the cached attempt before allowing another recording, even when
      // a background refresh is slow or fails after the committed response.
      queryClient.setQueryData<WordOfDayLog | null>(['word-of-day', child?.id, path?.effective_level], current =>
        current?.id === attempt.logId ? { ...current, attempts: attempt.attempts,
          accuracy: res.accuracy, correct: res.correct,
          xp_awarded: res.isFinal ? res.originalXpAwarded ?? res.xpAwarded : current.xp_awarded,
          completed_at: res.isFinal ? new Date().toISOString() : null } : current);
      setPendingAttempt(null);
      if (res.isFinal && res.correct) setJustAwardedXp(res.xpAwarded);
      if (res.newlyUnlockedBadges?.length) setNewlyUnlockedBadges(res.newlyUnlockedBadges);
      setFeedbackMessage(readingFeedbackMessage(res.accuracy, { gradeLevel: child?.grade_level, difficulty: path?.effective_level, correct: res.correct === true, completed: res.isFinal, repeatedErrors: res.correct ? 0 : attempt.attempts }));
      setJustAnswered(true);
      setWasWrongAttempt(!res.isFinal);
      void queryClient.invalidateQueries({ queryKey: ['word-of-day'] });
      void queryClient.invalidateQueries({ queryKey: ['student-progress'] });
      void queryClient.invalidateQueries({ queryKey: ['student-profile-progress'] });
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 400 || status === 404 || status === 409) {
        setPendingAttempt(null);
        void queryClient.invalidateQueries({ queryKey: ['word-of-day'] });
      }
      setError(err instanceof Error ? tagalogError(err) : 'May problema sa pag-save ng sagot.');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  const handleTry = () => {
    if (!canTry || !wordOfDay || listening || submittingRef.current || pendingAttempt) return;
    stopSpeech();
    setError(null);
    setWasWrongAttempt(false);
    setListening(true);
    stopRecognitionRef.current = listenOnce(
      'fil-PH',
      async ({ transcript, confidence }) => {
        setListening(false);
        setLastHeard(transcript);
        const assessment = assessSpeech(wordOfDay.word, transcript, confidence);
        if (assessment.outcome === 'retry') { setError(assessment.message); return; }
        await submitAttempt({ logId: wordOfDay.id, attempts: attemptsUsed + 1, transcript });
      },
      (message) => {
        setListening(false);
        setError(message);
      },
    );
  };

  const loadError = childError || pathError || wordError;
  if (isLoading || !wordOfDay) return <section className="home-word-card home-word-placeholder" id="salita-ngayon" aria-labelledby="home-word-title">
    <h2 id="home-word-title"><span aria-hidden="true">📣</span> Salita Ngayon</h2>
    <p role={loadError ? 'alert' : 'status'}>{loadError ? 'Hindi ma-load ang salita ngayon. Subukan muli.' : isLoading || childPending || pathPending ? 'Inihahanda ang iyong salita…' : !child ? 'Hindi makita ang iyong student profile. Ipaalam sa iyong guro.' : 'Wala pang salita para sa iyong antas. Balikan natin mamaya.'}</p>
    {loadError && <button type="button" className="home-purple-button" onClick={() => { void refetchChild(); void refetchPath(); if (child && path) void refetchWord(); }}>Subukan muli ang salita</button>}
  </section>;

  const syllables = getSyllableParts(wordOfDay.word);
  const syllableGroups = groupSyllables(wordOfDay.word, syllables);
  const startReading = () => {
    setSteps(previous => ({ id: wordOfDay.id, listened: previous.id === wordOfDay.id && previous.listened, read: true }));
    wordBoardRef.current?.focus({ preventScroll: true });
  };
  return <section id="salita-ngayon" className="home-word-card" aria-labelledby="home-word-title">
    <header className="home-word-heading"><span className="home-word-megaphone" aria-hidden="true">📣</span><div><h2 id="home-word-title">Salita Ngayon</h2><p>Makinig, basahin, at bigkasin ang salita.</p></div>{streak > 0 && <span className="home-word-streak"><Flame size={18} aria-hidden="true" /> Sunod-sunod!!</span>}</header>
    <div className="home-word-stage">
      <div className="home-word-signposts" aria-label="Mga hakbang sa salita">
        <button type="button" data-word-action="listen" onClick={playWord} aria-pressed={speechStatus !== 'idle'}><Volume2 size={24} aria-hidden="true" />{speechStatus !== 'idle' ? 'Ihinto' : 'Makinig'}</button>
        <button type="button" data-word-action="read" onClick={startReading} aria-pressed={read}><BookOpen size={24} aria-hidden="true" />Basahin</button>
        <button type="button" data-word-action="speak" onClick={handleTry} disabled={!canTry || listening || saving || Boolean(pendingAttempt)} aria-describedby="word-of-day-microphone-help"><Mic size={24} aria-hidden="true" />{listening ? 'Nakikinig…' : saving ? 'Sine-save…' : isDone ? 'Tapos na!' : 'Bigkasin'}</button>
      </div>
      <div ref={wordBoardRef} tabIndex={-1} role="group" className="home-word-board" data-reading={read} aria-label={`Salita: ${wordOfDay.word}`}>
        <p className="home-word-syllables"><span className="sr-only">{wordOfDay.word}</span>{syllableGroups ? syllableGroups.map((group, groupIndex) => <span key={groupIndex} aria-hidden="true">{groupIndex > 0 && ' '}{group.parts.map(({text: syllable,index}, partIndex) => <span key={index} className="home-syllable-group">{partIndex > 0 && <span className="home-syllable-divider">-</span>}<span className={index % 2 ? 'home-syllable-pink' : 'home-syllable-blue'} style={reading.activeIndex===index?{background:'#efe093',borderRadius:'.25em'}:undefined}>{syllable}</span></span>)}{group.suffix}</span>) : wordOfDay.word}</p>
        <button type="button" className="home-word-speaker" onClick={playWord} aria-label={speechStatus !== 'idle' ? 'Ihinto ang pagbasa' : 'Pakinggan ang salita'}><Volume2 size={27} aria-hidden="true" /></button>
        {reading.stage === 'syllables' && <button type="button" onClick={reading.skip}>Laktawan ang pantig</button>}
      </div>
      <div className="home-owl-bubble">{listening ? 'Nakikinig ako. Kaya mo ito!' : isDone ? 'Ang galing! Balik tayo bukas.' : 'Uliting bigkasin ang salita!'}</div>
    </div>
    <div className="home-word-feedback">
      {(error || reading.error) && <p role="alert" className="home-word-error">{error || reading.error}</p>}
      {pendingAttempt && !saving && <button type="button" className="home-purple-button" onClick={() => void submitAttempt(pendingAttempt)}>I-save muli ang sagot</button>}
      {isDone ? <PronunciationFeedback attemptId={`${wordOfDay.id}:${attemptsUsed}`} correct={Boolean(wordOfDay.correct)} accuracy={wordOfDay.accuracy} transcript={lastHeard||undefined} message={wordOfDay.correct ? `${feedbackMessage || fallbackDoneMessage} +${wordOfDay.xp_awarded} XP` : feedbackMessage || fallbackDoneMessage} speakText={feedbackMessage || fallbackDoneMessage} hint="Natapos mo na ito. Bumalik bukas para sa susunod na salita." word={wordOfDay.word} autoPlay={justAnswered} /> :
        <div className="home-word-help"><p id="word-of-day-microphone-help" aria-live="polite">{!isSpeechRecognitionSupported() ? 'Hindi suportado ng browser na ito ang pagkilala ng boses. Maaari ka pa ring makinig at magbasa.' : listening ? 'Magsalita nang malinaw.' : saving ? 'Sine-save ang iyong sagot…' : read ? 'Pindutin ang Bigkasin kapag handa ka na.' : 'Makinig muna, saka basahin ang mga pantig.'}</p><span role="img" aria-label={`${attemptsUsed} sa ${MAX_ATTEMPTS} pagsubok ang nagamit`}>{Array.from({ length: MAX_ATTEMPTS }, (_, index) => <i key={index} data-used={index < attemptsUsed} />)}</span></div>}
      {lastHeard && wasWrongAttempt && !isDone && <PronunciationFeedback attemptId={`${wordOfDay.id}:${attemptsUsed}`} correct={false} accuracy={wordOfDay.accuracy} transcript={lastHeard} message={feedbackMessage} hint="Ulitin natin. Pakinggan ang tamang bigkas!" word={wordOfDay.word} onRetry={handleTry} />}
      {lastHeard && !wasWrongAttempt && !isDone && <p>Narinig: “{lastHeard}”</p>}
    </div>
    <details className="home-word-meaning"><summary>Kahulugan at halimbawa <span aria-hidden="true">＋</span></summary><WordMeaning word={wordOfDay.word} compactControls emptyMessage="Wala pang kahulugan para sa salitang ito. Maaari mo pa rin itong pakinggan at basahin." /></details>
    {justAwardedXp !== null && <span className="sr-only">Nakakuha ng {justAwardedXp} XP</span>}
    <BadgeUnlockToast badgeIds={newlyUnlockedBadges} onDismiss={() => setNewlyUnlockedBadges([])} />
  </section>;
}
