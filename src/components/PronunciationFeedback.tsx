import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, RotateCcw, Star, Volume2, X } from 'lucide-react';
import { getReadingAssistantSettings } from '../lib/readingAssistantSettings';
import { playTtsSequence } from '../lib/ttsPlayer';
import { readingFeedbackBand } from '../lib/feedbackMessages';
import { TTSButton } from './a11y/TTSButton';
import { SlowTTSButton } from './a11y/SlowTTSButton';
import { ConfettiOverlay } from './ConfettiOverlay';
import applauseUrl from '../assets/applause-soft.wav';
import cheeringUrl from '../assets/kids-cheering-soft.wav';
import './pronunciation-feedback.css';

interface PronunciationFeedbackProps {
  correct: boolean; message: string; accuracy?: number | null; transcript?: string;
  rewardMessage?: string; speakText?: string; detail?: string; hint?: string; word?: string;
  className?: string; autoPlay?: boolean; attemptId?: string | number;
  onNext?: () => void; onRetry?: () => void;
}
export function PronunciationFeedback({ correct, message, accuracy, transcript, rewardMessage, speakText, detail, hint, word, className = '', autoPlay = true, attemptId, onNext, onRetry }: PronunciationFeedbackProps) {
  const [audioError, setAudioError] = useState('');
  const [effectError, setEffectError] = useState<'blocked' | 'failed' | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [closingSoon, setClosingSoon] = useState(false);
  const [dismissedToken, setDismissedToken] = useState<string | null>(null);
  const playback = useRef<AbortController | null>(null);
  const effects = useRef<HTMLAudioElement[]>([]);
  const effectRun = useRef(0);
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const effectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const score = typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= 100 ? Math.round(accuracy) : null;
  const attemptToken = `${attemptId ?? ''}|${message}|${detail ?? ''}|${transcript ?? ''}|${score ?? ''}`;
  const praise = speakText ?? message;
  const dismissed = dismissedToken === attemptToken;
  const cancelDismiss = useCallback(() => {
    if (dismissTimer.current !== null) clearTimeout(dismissTimer.current);
    dismissTimer.current = null;
  }, []);
  const dismiss = () => {
    cancelDismiss(); playback.current?.abort(); effectRun.current += 1; effects.current.forEach(sound => sound.pause()); setSpeaking(false); setClosingSoon(false); setDismissedToken(attemptToken);
  };
  const playEffect = useCallback(() => {
    const sound = effects.current[0];
    if (!sound) return;
    const run = ++effectRun.current;
    const current = () => effects.current[0] === sound && effectRun.current === run;
    if (effectTimer.current !== null) clearTimeout(effectTimer.current);
    effectTimer.current = null;
    setEffectError(null);
    const failed = (error: unknown) => {
      if (!current() || (error as { name?: string })?.name === 'AbortError') return;
      setEffectError((error as { name?: string })?.name === 'NotAllowedError' ? 'blocked' : 'failed');
    };
    try {
      sound.pause();
      if (sound.error) sound.load();
      sound.currentTime = 0;
      // Call play synchronously: a replay click must retain browser user activation.
      void sound.play().then(() => {
        if (!current()) return;
        setEffectError(null);
        effectTimer.current = setTimeout(() => {
          if (current()) sound.pause();
          effectTimer.current = null;
        }, correct ? 5500 : 6000);
      }).catch(failed);
    } catch (error) { failed(error); }
  }, [correct]);
  const replayEffect = () => {
    cancelDismiss(); setClosingSoon(false); playEffect();
  };
  const speakFeedback = useCallback(() => {
    cancelDismiss(); playback.current?.abort();
    const controller = new AbortController(); playback.current = controller;
    setAudioError(''); setSpeaking(true); setClosingSoon(false);
    // Effects can play even when the narration is loading or unavailable.
    playEffect();
    // The percentage stays visible; only the encouraging message/model is spoken.
    const sequence = !correct && word
      ? [{ text: praise, rate: 1 }, { text: 'Ulitin natin. Pakinggan mabuti.', rate: 1 }, { text: word, rate: 0.75 }]
      : [{ text: praise, rate: 1 }];
    void playTtsSequence(sequence, 'fil-PH', { signal: controller.signal, reportErrors: true }).then(completed => {
      if (controller.signal.aborted || playback.current !== controller) return;
      setSpeaking(false);
      if (completed && correct) {
        setClosingSoon(true);
        dismissTimer.current = setTimeout(() => {
          if (!controller.signal.aborted && playback.current === controller) setDismissedToken(attemptToken);
          dismissTimer.current = null;
        }, 6000);
      }
    }).catch(() => {
      if (controller.signal.aborted || playback.current !== controller) return;
      setSpeaking(false); setClosingSoon(false);
      setAudioError('Hindi natapos ang audio. Pindutin ang Pakinggan upang subukan muli.');
    });
  }, [attemptToken, cancelDismiss, correct, playEffect, praise, word]);
  useEffect(() => {
    if (autoPlay && !dismissed && getReadingAssistantSettings().feedbackAutoPlay) {
      let active = true;
      const sound = new Audio(correct ? cheeringUrl : applauseUrl);
      sound.preload = 'auto';
      // The files already have 20% gain; iOS can ignore the media volume property.
      sound.volume = 1;
      effects.current = [sound];
      setEffectError(null);
      sound.onerror = () => { if (active && effects.current[0] === sound) setEffectError('failed'); };
      speakFeedback();
      return () => {
        active = false; effectRun.current += 1; sound.onerror = null;
        if (effectTimer.current !== null) clearTimeout(effectTimer.current);
        effectTimer.current = null;
        sound.pause();
        if (effects.current[0] === sound) effects.current = [];
        cancelDismiss(); playback.current?.abort();
      };
    }
    return () => { cancelDismiss(); playback.current?.abort(); };
  }, [attemptToken, autoPlay, cancelDismiss, correct, dismissed, speakFeedback]);
  const details = <div className="reading-feedback-result">
    {score !== null && <div className="reading-feedback-score" aria-label={`Kabuuang kawastuhan: ${score}%`}>
      <strong>{score}<span>%</span></strong><span>Kabuuang kawastuhan</span><small>{readingFeedbackBand(score, correct)}</small>
    </div>}
    {(word || transcript || detail) && <dl className="reading-feedback-details">
      {word && <div><dt>Babasahin</dt><dd>{word}</dd></div>}
      {transcript && <div><dt>Narinig na bigkas</dt><dd>{transcript}</dd></div>}{detail && <div><dt>Gabay sa pagbasa</dt><dd>{detail}</dd></div>}
    </dl>}
  </div>;
  if (!autoPlay) return <div role="status" aria-live="polite" className={`reading-feedback-inline ${className}`}>
    <p className="reading-feedback-toast-message">{message}</p>{details}
    {hint && <p className="reading-feedback-toast-hint">{hint}</p>}{rewardMessage && <p className="reading-feedback-reward">{rewardMessage}</p>}
    <div className="mt-2 flex flex-wrap justify-center gap-2"><TTSButton text={praise} rate={0.9} ariaLabel="Pakinggan ang positibong mensahe" />{word && <><TTSButton text={word} /><SlowTTSButton text={word} /></>}</div>
  </div>;
  if (dismissed || typeof document === 'undefined') return null;
  return createPortal(<>
    {correct && <ConfettiOverlay trigger={attemptToken} />}
    <div className="reading-feedback-layer">
      <section className="reading-feedback-toast" aria-label="Resulta ng iyong pagbasa" data-correct={correct}>
        <div className="reading-feedback-toast-main">
          <span className="reading-feedback-toast-star" aria-hidden="true"><Star size={28} /></span>
          <div className="reading-feedback-toast-copy"><p className="reading-feedback-eyebrow">Resulta ng Iyong Pagbasa</p><p role="status" aria-live="polite" aria-atomic="true" className="reading-feedback-toast-message">{message}</p></div>
          <button type="button" className="reading-feedback-toast-close" aria-label="Isara ang mensahe" onClick={dismiss}><X size={22} /></button>
        </div>
        {details}
        {hint && <p className="reading-feedback-toast-hint">{hint}</p>}{rewardMessage && <p className="reading-feedback-reward">{rewardMessage}</p>}
        {audioError && <p role="alert" className="reading-feedback-toast-error">{audioError}</p>}
        {effectError && <p role={effectError === 'blocked' ? 'status' : 'alert'} className="reading-feedback-toast-error">{effectError === 'blocked' ? 'Pindutin upang marinig ang cheering o palakpakan.' : 'Hindi ma-load ang sound effect. Subukan muli.'} <button type="button" className="reading-feedback-effect-retry" onClick={replayEffect}>Pakinggan ang sound effect</button></p>}
        <div className="reading-feedback-footer"><p className="reading-feedback-playback" aria-live="polite">{speaking ? 'Binabasa ng system ang mensahe.' : closingSoon ? 'Magsasara makalipas ang 6 na segundo.' : !correct ? 'Pakinggan ang gabay, subukang muli, o isara ang mensahe.' : 'Pakinggan muli o isara ang mensahe.'}</p>
          <div className="reading-feedback-toast-actions">
            <button type="button" className="reading-feedback-toast-listen" aria-label="Pakinggan ang positibong mensahe" onClick={speakFeedback}><Volume2 size={20} aria-hidden="true" />{speaking ? 'Pakinggan Muli' : 'Pakinggan'}</button>
            {!correct && onRetry && <button type="button" className="reading-feedback-toast-retry" onClick={onRetry}><RotateCcw size={19} aria-hidden="true" />Ulitin</button>}
            {onNext && <button type="button" className="reading-feedback-toast-next" onClick={onNext}>Susunod<ArrowRight size={19} aria-hidden="true" /></button>}
          </div>
        </div>
      </section>
    </div>
  </>, document.body);
}
