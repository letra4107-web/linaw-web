import { tagalogError } from '../../lib/validationMessages';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabaseClient';
import { practiceRewardMessage } from '../../lib/progressReward';
import {recordVerifiedAnswer} from '../../lib/progressEvents';
import { api } from '../../lib/api';
import { assessSpeech, isSpeechRecognitionSupported, listenOnce, type RecognitionHandle } from '../../lib/speech';
import { syllabifyWord } from '../../lib/syllabify';
import { getSyllableParts } from '../../lib/practiceSyllables';
import { getReadingAssistantSettings } from '../../lib/readingAssistantSettings';
import { readingFeedbackMessage } from '../../lib/feedbackMessages';
import { SyllableKaraokeText } from '../../components/SyllableKaraokeText';
import { PronunciationFeedback } from '../../components/PronunciationFeedback';
import { IconLabel } from '../../components/a11y/IconLabel';
import {ReadingListenButton} from '../../components/student/ReadingListenButton';
import { ReadingTarget } from '../../components/student/ReadingTarget';
import { WordMeaning } from '../../components/student/WordMeaning';
import { cardStyle } from '../../lib/cardStyle';
import { trackEvent } from '../../lib/analytics';
import { getTtsPlaybackRate } from '../../lib/ttsSettings';
import { stopTtsPlayback, resolveTtsAudio, resolveSyllableAudio, ttsGenerationRate } from '../../lib/ttsPlayer';
import listenIllustration from '../../assets/illustrations/owl-world/owl-listening.png';
import './practice-reference.css';

type Mode = 'say' | 'listen';

interface WordRow {
  id: string;
  word: string;
  syllableHyphenation?: string | null;
}

const MODE_THEME: Record<Mode, { brand: string }> = {
  say: { brand: '--color-primary' },
  listen: { brand: '--color-primary' },
};

function pickRandom(words: WordRow[], excludeId?: string): WordRow | undefined {
  const pool = excludeId ? words.filter((w) => w.id !== excludeId) : words;
  const source = pool.length > 0 ? pool : words;
  if (source.length === 0) return undefined;
  return source[Math.floor(Math.random() * source.length)];
}

// Keeps the same practice word across a page reload/refresh -- only "Susunod na Salita"
// (or a completed attempt) should ever swap it out, not simply navigating back to the page.
const CURRENT_WORD_STORAGE_KEY = 'linawletra-practice-current-word';

function readSavedWord(words: WordRow[]): WordRow | undefined {
  const savedId = sessionStorage.getItem(CURRENT_WORD_STORAGE_KEY);
  return savedId ? words.find((w) => w.id === savedId) : undefined;
}

function saveCurrentWord(word: WordRow | null) {
  if (word) sessionStorage.setItem(CURRENT_WORD_STORAGE_KEY, word.id);
  else sessionStorage.removeItem(CURRENT_WORD_STORAGE_KEY);
}

export default function Practice() {
  const [searchParams, setSearchParams] = useSearchParams();
  const mode: Mode = searchParams.get('mode') === 'listen' ? 'listen' : 'say';
  const theme = MODE_THEME[mode];

  const [current, setCurrent] = useState<WordRow | null>(null);
  const [wordHistory, setWordHistory] = useState<WordRow[]>([]);
  const [correctWords, setCorrectWords] = useState<Set<string>>(() => new Set());
  const [listening, setListening] = useState(false);
  const [savingAttempt, setSavingAttempt] = useState(false);
  const [lastResult, setLastResult] = useState<{ attemptId: string; transcript: string; accuracy: number; correct: boolean; message: string; rewardMessage: string } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [streak, setStreak] = useState(0);
  const [speechStatus, setSpeechStatus] = useState<'idle' | 'loading' | 'speaking'>('idle');
  const [activeSyllable, setActiveSyllable] = useState<number | null>(null);
  const speechAudioRef = useRef<HTMLAudioElement | null>(null);
  const playbackRequestRef = useRef(0);
  const karaokeFrameRef = useRef<number | null>(null);
  const stopRecognitionRef = useRef<RecognitionHandle | null>(null);

  const { data: path } = useQuery({
    queryKey: ['student-learn-path'],
    queryFn: () => api<{ effective_level: string }>('/student/learn/path', { auth: true }),
  });

  const { data: words, isLoading: loadingWords } = useQuery({
    queryKey: ['practice-words', path?.effective_level],
    queryFn: async () => {
      const level = path!.effective_level || 'Beginner';
      if (!['Beginner', 'Intermediate', 'Advanced'].includes(level)) {
        throw new Error('Hindi wasto ang antas ng pagbasa. Subukan muli.');
      }
      const { data, error: err } = await supabase
        .from('reading_content')
        .select('id, content_text, syllable_hyphenation')
        .eq('content_type', 'word')
        .eq('is_active', true)
        .eq('level', level)
        .limit(200);
      if (err) throw err;
      return (data || []).map((row) => ({ id: row.id, word: row.content_text, syllableHyphenation: row.syllable_hyphenation })) as WordRow[];
    },
    enabled: Boolean(path?.effective_level),
  });

  useEffect(() => {
    if (words && words.length > 0 && !current) {
      const restored = readSavedWord(words) ?? pickRandom(words) ?? null;
      setCurrent(restored);
      saveCurrentWord(restored);
    }
  }, [words, current]);

  useEffect(() => {
    return () => {
      playbackRequestRef.current += 1;
      stopRecognitionRef.current?.cancel();
      speechAudioRef.current?.pause();
      if (karaokeFrameRef.current !== null) cancelAnimationFrame(karaokeFrameRef.current);
    };
  }, []);

  const stopKaraoke = () => {
    if (karaokeFrameRef.current !== null) cancelAnimationFrame(karaokeFrameRef.current);
    karaokeFrameRef.current = null;
    setActiveSyllable(null);
  };

  // ElevenLabs timestamps are in source-audio time, even during slow playback.
  const startKaraoke = (audio: HTMLAudioElement, timepoints: number[]) => {
    stopKaraoke();
    if (timepoints.length === 0) return;
    const updateHighlight = () => {
      let nextIndex = -1;
      for (let i = 0; i < timepoints.length && audio.currentTime >= timepoints[i]; i += 1) nextIndex = i;
      setActiveSyllable(nextIndex < 0 ? null : nextIndex);

      if (!audio.paused && !audio.ended) karaokeFrameRef.current = requestAnimationFrame(updateHighlight);
    };

    updateHighlight();
  };

  const stopSpeech = () => {
    playbackRequestRef.current += 1;
    speechAudioRef.current?.pause();
    speechAudioRef.current = null;
    stopTtsPlayback();
    stopKaraoke();
    setSpeechStatus('idle');
  };

  const nextWord = () => {
    if (!words || savingAttempt || pendingRetry) return;
    stopRecognitionRef.current?.cancel();
    stopRecognitionRef.current = null;
    setListening(false);
    stopSpeech();
    const next = pickRandom(words, current?.id) ?? null;
    if (current && next?.id !== current.id) setWordHistory(history => [...history, current]);
    setCurrent(next);
    saveCurrentWord(next);
    setLastResult(null);
    setError(null);
  };

  const previousWord = () => {
    const previous = wordHistory.at(-1);
    if (!previous || savingAttempt || pendingRetry) return;
    stopRecognitionRef.current?.cancel();
    stopRecognitionRef.current = null;
    setListening(false);
    stopSpeech();
    setCurrent(previous);
    saveCurrentWord(previous);
    setWordHistory(history => history.slice(0, -1));
    setLastResult(null);
    setError(null);
  };

  const switchMode = (next: Mode) => {
    stopRecognitionRef.current?.cancel();
    stopRecognitionRef.current = null;
    setListening(false);
    stopSpeech();
    setSearchParams({ mode: next });
    setLastResult(null);
    setError(null);
    setStreak(0);
  };

  const playWord = async (readingMode: 'normal' | 'slow' = 'normal') => {
    if (!current || savingAttempt) return;
    if (speechStatus === 'speaking') {
      stopSpeech();
      return;
    }
    setSpeechStatus('loading');
    setError(null);
    stopTtsPlayback();
    const playbackRequest = ++playbackRequestRef.current;
    try {
      const rate = readingMode === 'slow' ? getReadingAssistantSettings().slowReadingRate : 1;
      const syllables = getSyllableParts(current.word, current.syllableHyphenation);
      const [timed, wholeWordUrl] = await Promise.all([
        readingMode === 'normal' ? resolveSyllableAudio(current.word, syllables, rate) : Promise.resolve(null),
        resolveTtsAudio(current.word, rate, { mode: 'auto' }),
      ]);
      if (playbackRequest !== playbackRequestRef.current) return;
      if (readingMode === 'normal' && !timed) throw new Error('Hindi ma-play ang bawat pantig ngayon. Subukan muli.');
      if (!wholeWordUrl) throw new Error('Hindi ma-load ang audio.');
      const playClip = async (url: string, timepoints?: number[]) => {
        if (playbackRequest !== playbackRequestRef.current) return;
        const audio = new Audio(url);
        audio.playbackRate = getTtsPlaybackRate(rate, ttsGenerationRate(url));
        speechAudioRef.current = audio;
        audio.onended = () => {
          if (playbackRequest !== playbackRequestRef.current) return;
          stopKaraoke();
          if (timepoints) {
            void playClip(wholeWordUrl).catch(() => {
              if (playbackRequest !== playbackRequestRef.current) return;
              stopSpeech(); setError('Hindi ma-play ang buong salita. Subukan muli.');
            });
          } else {
            setSpeechStatus('idle');
            speechAudioRef.current = null;
          }
        };
        audio.onerror = () => {
          if (playbackRequest !== playbackRequestRef.current) return;
          stopSpeech();
          setError('Hindi ma-play ang audio ngayon. Subukan muli.');
        };
        setSpeechStatus('speaking');
        await audio.play();
        if (timepoints && playbackRequest === playbackRequestRef.current && speechAudioRef.current === audio && !audio.ended) startKaraoke(audio, timepoints);
      };
      await playClip(timed?.url ?? wholeWordUrl, timed?.timepoints);
    } catch (caught) {
      if (playbackRequest !== playbackRequestRef.current) return;
      trackEvent('speech_request_failed', { surface: 'practice' });
      stopSpeech();
      setError(caught instanceof Error ? caught.message : 'Hindi ma-play ang audio ngayon.');
    }
  };

  const [pendingRetry,setPendingRetry]=useState<{contentId:string;transcript:string}|null>(null);
  const saveInFlight=useRef(false);
  const saveAnswer=async(input:{contentId:string;transcript:string})=>{
    if(saveInFlight.current)return;
    saveInFlight.current=true;setSavingAttempt(true);
    try{const saved=await recordVerifiedAnswer({...input,source:'practice'});const result=saved.result;
      setPendingRetry(null);setError(null);
      setLastResult({attemptId:crypto.randomUUID(),transcript:input.transcript,accuracy:result.accuracy,correct:result.correct,message:readingFeedbackMessage(result.accuracy),rewardMessage:practiceRewardMessage(saved)});
      if (result.correct) setCorrectWords(previous => new Set(previous).add(input.contentId));
      if(!saved.replayed)setStreak(s=>result.correct?s+1:0);
      trackEvent('reading_attempt_completed',{surface:'practice',mode,correct:result.correct});
    }catch(caught){const err=caught as Error&{pendingTranscript?:string};setPendingRetry({...input,transcript:err.pendingTranscript||input.transcript});setError(tagalogError(err)||'Hindi pa nakumpirma ang pag-save. I-save muli ang parehong sagot.');}
    finally{saveInFlight.current=false;setSavingAttempt(false);}
  };
  const handleTry = () => {
    if (!current || listening || savingAttempt || pendingRetry) return;
    stopSpeech();
    setLastResult(null);
    setError(null);
    setListening(true);
    trackEvent('reading_attempt_started', { surface: 'practice', mode });
    stopRecognitionRef.current = listenOnce(
      'fil-PH',
      async ({ transcript, confidence }) => {
        stopRecognitionRef.current = null;
        setListening(false);
        const assessment = assessSpeech(current.word, transcript, confidence);
        if (assessment.outcome === 'retry') { setError(assessment.message); return; }
        await saveAnswer({contentId:current.id,transcript});
      },
      (message) => {
        stopRecognitionRef.current = null;
        setListening(false);
        setError(message);
        trackEvent('reading_attempt_failed', { surface: 'practice', mode });
      },
    );
  };

  const stopRecording = () => {
    stopRecognitionRef.current?.();
  };

  return (
    <div className={`practice-reference ${mode === 'listen' ? 'practice-reference-listen' : ''} mx-auto flex w-full max-w-5xl flex-col gap-4 pb-4 sm:gap-5`}>
      <Link to="/student" className="student-back-button"><span aria-hidden="true">←</span> Bumalik sa Simula</Link>
      <div
        className="practice-reference-hero overflow-hidden rounded-3xl px-5 py-2 text-white shadow-card sm:px-8 sm:py-2"
        style={{ backgroundColor: `var(${theme.brand})` }}
      >
        <div className="practice-reference-hero-content flex flex-wrap items-center justify-center gap-3 text-center">
          <div>
            <h1 className="text-2xl font-bold sm:text-3xl">
              {mode === 'say' ? '🎙️ Sabihin ang Salita' : '🔊 Pakinggan at Basahin'}
            </h1>
            <p className="mt-1 text-sm text-white/90 sm:text-base">
              {mode === 'say'
                ? 'Basahin nang malakas ang salita sa ibaba.'
                : "Sundan ng mata ang bawat pantig habang binabasa ito para sa iyo."}
            </p>
          </div>
          {streak >= 2 && (
            <span className="flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-xs font-semibold backdrop-blur">
              🔥 Sunod-sunod!
            </span>
          )}
        </div>
      </div>

      <div className="practice-reference-tabs grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => switchMode('say')}
          aria-pressed={mode === 'say'}
          className={`practice-reference-tab flex min-h-11 items-center justify-center gap-2 rounded-2xl border-2 px-3 py-2 text-sm font-semibold transition-all ${
            mode === 'say'
              ? 'border-transparent bg-[var(--color-brand-coral)] text-white shadow-md'
              : 'border-[var(--color-border)] text-[var(--color-text)] hover:border-[var(--color-brand-coral)]'
          }`}
        >
          <IconLabel icon="🎙️" label="Sabihin ang Salita" />
        </button>
        <button
          type="button"
          onClick={() => switchMode('listen')}
          aria-pressed={mode === 'listen'}
          className={`practice-reference-tab practice-reference-listen-tab flex min-h-11 items-center justify-center gap-2 rounded-2xl border-2 px-3 py-2 text-sm font-semibold transition-all ${
            mode === 'listen'
              ? 'border-transparent bg-[var(--color-brand-teal)] text-white shadow-md'
              : 'border-[var(--color-border)] text-[var(--color-text)] hover:border-[var(--color-brand-teal)]'
          }`}
        >
          <IconLabel icon="🔊" label="Pakinggan at Basahin" />
        </button>
      </div>

      <div className="practice-reference-card rounded-3xl border p-4 shadow-card sm:p-5" style={cardStyle(theme.brand, 8, 28)}>
        {loadingWords || !current ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-[var(--color-border)] border-t-[var(--color-primary)]" />
            <p className="text-[var(--color-text-muted)]">Naglo-load...</p>
          </div>
        ) : (
          <div className="practice-reference-content flex flex-col items-center gap-4 text-center">
            <div className="practice-reference-progress flex w-full flex-wrap items-center justify-between gap-3 text-xs font-bold tracking-[.08em] sm:text-sm">
              <span className="rounded-full px-4 py-2">{mode === 'listen' ? '🎧 Listen Mode' : '📖 Salitang babasahin'}</span>
              {mode === 'say' && <span className="rounded-full px-4 py-2">● Antas: {path?.effective_level === 'Advanced' ? 'Mahirap' : path?.effective_level === 'Intermediate' ? 'Katamtaman' : 'Madali'}</span>}
              <span className="practice-reference-count" aria-label={`${correctWords.size} sa ${words?.length ?? 0} salitang nabigkas nang tama`}>{correctWords.size} / {words?.length ?? 0} <i><b style={{ width: `${words?.length ? Math.min(100, correctWords.size / words.length * 100) : 0}%` }} /></i></span>
              <span className="practice-listen-navigation"><button type="button" onClick={previousWord} disabled={!wordHistory.length || savingAttempt || Boolean(pendingRetry)} aria-label="Nakaraang salita">← <span>Nakaraan</span></button><button type="button" onClick={nextWord} disabled={savingAttempt || Boolean(pendingRetry)} aria-label="Susunod na salita"><span>Susunod</span> →</button></span>
            </div>
            <ReadingTarget compact label={mode === 'say' ? 'Salitang babasahin' : 'Pakinggan at sundan'} tone={theme.brand} className="practice-reference-word w-full">
              <div style={{'--word-units': Math.max(8, current.word.length * 1.15)} as CSSProperties} data-long-word={current.word.length > 14 || undefined} className={`practice-word-content ${mode === 'listen' ? 'practice-listen-content ' : ''}flex flex-col items-center justify-center gap-3`}>
                {mode === 'listen' && <img src={listenIllustration} alt="Kuwagong nakikinig gamit ang headphones" className="practice-listen-illustration" />}
                {mode === 'listen' ? (
                  <SyllableKaraokeText
                    syllables={getSyllableParts(current.word, current.syllableHyphenation)}
                    activeIndex={activeSyllable}
                    colorVar={theme.brand}
                    highlightDifficult
                  />
                ) : (
                  <p className="text-4xl font-extrabold tracking-wide sm:text-5xl" style={{ color: `var(${theme.brand})` }}>
                    {current.word.split(/(\s+|-)/).map((part, partIndex) => {
                      if (/^(\s+|-)$/.test(part)) return part;
                      let offset = 0;
                      const units = syllabifyWord(part);
                      return units.map((unit, unitIndex) => {
                        const original = part.slice(offset, offset + unit.length);
                        offset += unit.length;
                        return <span key={`${partIndex}-${unitIndex}`}>{original}{unitIndex < units.length - 1 && <wbr />}</span>;
                      });
                    })}
                  </p>
                )}
                {mode === 'listen' && <div className="flex flex-wrap items-center justify-center gap-2">
                  <ReadingListenButton status={speechStatus} onClick={() => void playWord()}/>
                </div>}
              </div>
            </ReadingTarget>
            {mode === 'listen' && (
              <div className="practice-listen-actions">
                <button type="button" onClick={() => void playWord()} disabled={speechStatus === 'loading'}>
                  <IconLabel icon={speechStatus === 'loading' ? '⏳' : speechStatus === 'speaking' ? '⏹️' : '🔊'} label={speechStatus === 'loading' ? 'Naglo-load...' : speechStatus === 'speaking' ? 'Ihinto ang Pagbasa' : 'Basahin nang Malakas'} />
                </button>
                <button type="button" onClick={() => void playWord('slow')} disabled={speechStatus !== 'idle'}><IconLabel icon="🐢" label="Bigkasin nang mabagal" /></button>
              </div>
            )}
            <WordMeaning word={current.word} className="practice-reference-meaning" compactControls hideControls={mode === 'listen'} />

            {mode === 'listen' ? (
              <>
                <p className="text-sm font-medium text-[var(--color-text-muted)]">
                  Pakinggan ang salita at ulitin.
                </p>
                <button
                  type="button"
                  onClick={() => switchMode('say')}
                  className="min-h-11 rounded-full bg-[var(--color-primary)] px-5 py-2 text-sm font-semibold text-white shadow-card transition-transform hover:-translate-y-0.5 active:scale-95"
                >
                  <IconLabel icon="🎙️" label="Subukan Pakinggan Muli" />
                </button>
              </>
            ) : !isSpeechRecognitionSupported() ? (
              <p className="text-sm text-[var(--color-text-muted)]">
                Hindi suportado ng browser na ito ang pagkilala ng boses.
              </p>
            ) : (
              <>
                <button
                  type="button"
                  onClick={listening ? stopRecording : handleTry}
                  disabled={savingAttempt}
                  aria-label={savingAttempt ? 'Sinusuri ang iyong sagot' : listening ? 'Itigil ang pakikinig' : 'Simulan ang pagbigkas'}
                  aria-describedby="practice-microphone-help"
                  className={`relative flex h-18 w-18 items-center justify-center rounded-full text-3xl text-white shadow-card transition-transform hover:scale-105 active:scale-95 disabled:opacity-70 ${
                    listening ? 'bg-[var(--color-warning)]' : savingAttempt ? 'bg-[var(--color-text-muted)]' : ''
                  }`}
                  style={!listening ? { backgroundColor: `var(${theme.brand})` } : undefined}
                >
                  {listening && <span className="absolute inset-0 animate-ping rounded-full bg-[var(--color-danger)]/60" />}
                  <span className="relative">🎤</span>
                </button>
                <p id="practice-microphone-help" aria-live="polite" className="text-sm font-medium text-[var(--color-text-muted)]">
                  {savingAttempt ? 'Sinusuri at sine-save ang sagot...' : listening ? 'Nakikinig... pindutin para ihinto' : 'Pindutin ang mic at bigkasin'}
                </p>
              </>
            )}

            {lastResult && (
              <PronunciationFeedback
                attemptId={lastResult.attemptId}
                className="w-full"
                correct={lastResult.correct}
                message={lastResult.message}
                accuracy={lastResult.accuracy}
                transcript={lastResult.transcript}
                rewardMessage={lastResult.rewardMessage}
                hint={!lastResult.correct ? 'Ulitin natin, pakinggan mo ang tamang bigkas! 🔊' : undefined}
                word={current?.word}
                onNext={nextWord}
                onRetry={handleTry}
              />
            )}
            {pendingRetry && <button disabled={savingAttempt} className="rounded-xl bg-purple-100 p-3" onClick={()=>void saveAnswer(pendingRetry)}>I-save muli ang parehong sagot</button>}
      {error && (
              <p role="alert" className="w-full rounded-2xl bg-[var(--color-danger-soft)] px-4 py-3 text-sm text-[var(--color-danger)]">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={nextWord}
              disabled={savingAttempt || Boolean(pendingRetry)}
              className="min-h-11 rounded-full border border-[var(--color-border)] bg-white px-5 py-2 text-sm font-semibold hover:border-[var(--color-primary)]"
            >
              <IconLabel icon="➡️" label="Susunod na Salita" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
