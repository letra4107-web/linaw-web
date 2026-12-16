import { useCallback, useEffect, useRef, useState } from 'react';
import { readingGroups } from './readingSequence';
import { resolveTtsAudio, stopTtsPlayback, ttsGenerationRate } from './ttsPlayer';
import { getTtsPlaybackRate } from './ttsSettings';

type Stage = 'idle' | 'loading' | 'whole' | 'syllables' | 'repeat';
let activeStop: (() => void) | null = null;
export function stopReadingSequence() { activeStop?.(); activeStop = null; }

/** Whole text → grouped syllables → whole text, or syllables only on request. */
export function useReadingSequence() {
  const [stage, setStage] = useState<Stage>('idle');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [error, setError] = useState('');
  const run = useRef(0);
  const skipRef = useRef(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const release = useRef<(() => void) | null>(null);
  const releasePending = useRef<(() => void) | null>(null);
  const frame = useRef<number | null>(null);
  const stop = useCallback(() => {
    run.current++;
    audio.current?.pause();
    release.current?.();
    releasePending.current?.(); releasePending.current = null;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null; audio.current = null; release.current = null;
    setActiveIndex(null); setStage('idle');
  }, []);
  useEffect(() => () => { stop(); if (activeStop === stop) activeStop = null; }, [stop]);
  const skip = useCallback(() => {
    if (skipRef.current) return;
    skipRef.current = true;
    releasePending.current?.(); releasePending.current = null;
    if (audio.current && release.current) { audio.current.pause(); release.current(); }
  }, []);
  const play = useCallback(async (text: string, options: { curated?: string | null; rate?: number; guide?: boolean; syllablesOnly?: boolean; onDone?: () => void } = {}) => {
    activeStop?.(); stopTtsPlayback(); window.dispatchEvent(new Event('linaw-reading-start'));
    const id = ++run.current; activeStop = stop; skipRef.current = false;
    setError(''); setStage('loading');
    const rate = options.rate ?? 1;
    const syllableRate = Math.min(1.2, rate * 1.15);
    const groups = readingGroups(text, options.curated);
    const hasGuide = options.guide !== false && groups.length > 0 && !/^(?:[a-zñ]|ng)$/iu.test(text.trim());
    const syllablesOnly = options.syllablesOnly === true && hasGuide;
    const valid = () => id === run.current;
    const prepareGroup = (index: number) => {
      const group = groups[index];
      if (group && valid() && !skipRef.current) void Promise.all(group.parts.map(part => resolveTtsAudio(part, syllableRate, {mode:'syllable'})));
    };
    const clip = (url: string, timepoints?: number[], base = 0, playbackRate = rate, highlightIndex?: number) => new Promise<void>((resolve, reject) => {
      if (!valid()) { resolve(); return; }
      const element = new Audio(url); audio.current = element;
      element.playbackRate = getTtsPlaybackRate(playbackRate, ttsGenerationRate(url));
      let finished = false;
      const finish = () => { if (finished) return; finished = true; if (frame.current !== null) cancelAnimationFrame(frame.current); frame.current = null; if (audio.current === element) audio.current = null; if (release.current === finish) release.current = null; setActiveIndex(null); resolve(); };
      release.current = finish; element.onended = finish;
      element.onerror = () => { reject(new Error('Hindi ma-play ang audio. Subukan muli.')); finish(); };
      const update = () => { if (!valid() || element.paused || element.ended) return; let index = -1; timepoints?.forEach((time, i) => { if (element.currentTime >= time) index = i; }); setActiveIndex(index < 0 ? null : base + index); frame.current = requestAnimationFrame(update); };
      element.onplaying = () => { if (highlightIndex !== undefined && valid()) setActiveIndex(highlightIndex); };
      element.play().then(() => { if (timepoints && valid()) update(); }).catch(() => { reject(new Error('Hindi ma-play ang audio. Subukan muli.')); finish(); });
    });
    try {
      let whole: string | null = null;
      if (!syllablesOnly) {
        whole = await resolveTtsAudio(text, rate, { mode: 'auto' });
        if (!valid()) return;
        if (!whole) throw new Error('Hindi ma-load ang audio. Subukan muli.');
      }
      if (hasGuide) { prepareGroup(0); prepareGroup(1); }
      if (whole && !syllablesOnly) { setStage('whole'); await clip(whole); }
      if (!valid()) return;
      // Single-letter sounds are taught as sounds, without an extra syllable reading.
      if (hasGuide) {
        setStage('syllables');
        for (const [index, group] of groups.entries()) {
          if (!valid() || skipRef.current) break;
          prepareGroup(index + 1);
          for (const [partIndex, part] of group.parts.entries()) {
            if (!valid() || skipRef.current) break;
            let releaseThisRequest: (() => void) | null = null;
            const url = await Promise.race([
              resolveTtsAudio(part, syllableRate, {mode:'syllable'}),
              new Promise<null>(resolve => { releaseThisRequest = () => resolve(null); releasePending.current = releaseThisRequest; }),
            ]);
            if (releasePending.current === releaseThisRequest) releasePending.current = null;
            if (!valid() || skipRef.current) break;
            if (!url) throw new Error('Hindi ma-play ang gabay sa pantig. Subukan muli.');
            await clip(url, undefined, 0, syllableRate, group.firstIndex + partIndex);
          }
          if (valid() && !skipRef.current && index < groups.length - 1) await new Promise(resolve => setTimeout(resolve, 80));
        }
        if (!valid()) return;
        if (whole && !syllablesOnly) { setStage('repeat'); await clip(whole); }
      }
      if (valid()) { setStage('idle'); setActiveIndex(null); if (activeStop === stop) activeStop = null; options.onDone?.(); }
    } catch (e) {
      if (valid()) { setStage('idle'); setActiveIndex(null); setError(e instanceof Error ? e.message : 'Hindi ma-play ang audio.'); }
    }
  }, [stop]);
  return { stage, activeIndex, error, play, stop, skip };
}
