import { api } from './api';
import { getTtsPlaybackRate, getTtsRate, isIsolatedFilipinoVowel } from './ttsSettings';
import { createFilipinoUtterance } from './filipinoVoice';

// Lightweight, cache-backed TTS playback used for auto-playing feedback text/pronunciation
// (e.g. reading the praise message, then the correct word). Buttons and automatic
// playback share the same cache. Everything resolves only once playback has *finished*
// (not just started), so callers can chain several utterances in order (playTtsSequence).
const audioCache = new Map<string, string>();
const audioGenerationRates = new Map<string, number>();
const TTS_AUDIO_CACHE_VERSION = 'fil-phonetics-v14';
const pendingAudio = new Map<string, Promise<string | null>>();
type TimedSyllableAudio = { url: string; timepoints: number[] };
const syllableAudioCache = new Map<string, TimedSyllableAudio>();
const pendingSyllableAudio = new Map<string, Promise<TimedSyllableAudio | null>>();
export type FilipinoTtsMode = 'auto' | 'normal' | 'slow' | 'letter_sound' | 'letter_name' | 'syllable';
let activeSequenceId = 0;
let activeSequenceAudio: HTMLAudioElement | null = null;
let cancelActivePlayback: (() => void) | null = null;

function base64ToObjectUrl(base64: string): string {
  const bytes = atob(base64);
  const buffer = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) buffer[i] = bytes.charCodeAt(i);
  return URL.createObjectURL(new Blob([buffer], { type: 'audio/mpeg' }));
}

interface PlaybackOptions { signal?: AbortSignal; reportErrors?: boolean; mode?: FilipinoTtsMode; publicAccess?: boolean; onStart?: () => void }

function playAudioAndWait(url: string, rate: number, sequenceId?: number, options: PlaybackOptions = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted || (sequenceId !== undefined && sequenceId !== activeSequenceId)) {
      resolve();
      return;
    }
    const audio = new Audio(url);
    audio.playbackRate = getTtsPlaybackRate(rate, audioGenerationRates.get(url));
    if (sequenceId !== undefined) {
      activeSequenceAudio?.pause();
      activeSequenceAudio = audio;
    }
    const finish = () => {
      options.signal?.removeEventListener('abort', cancel);
      if (activeSequenceAudio === audio) activeSequenceAudio = null;
      if (cancelActivePlayback === cancel) cancelActivePlayback = null;
      resolve();
    };
    const cancel = () => { audio.pause(); finish(); };
    const fail = () => {
      options.signal?.removeEventListener('abort', cancel);
      if (activeSequenceAudio === audio) activeSequenceAudio = null;
      if (cancelActivePlayback === cancel) cancelActivePlayback = null;
      reject(new Error('Hindi tumugtog ang tunog. Subukan muli ang audio button.'));
    };
    if (sequenceId !== undefined) cancelActivePlayback = cancel;
    options.signal?.addEventListener('abort', cancel, { once: true });
    audio.onended = finish;
    audio.onplaying = () => options.onStart?.();
    audio.onerror = fail;
    audio.play().catch(fail);
  });
}

function playBrowserAndWait(text: string, rate: number, sequenceId?: number, options: PlaybackOptions = {}): Promise<boolean> {
  if (options.signal?.aborted || (sequenceId !== undefined && sequenceId !== activeSequenceId)) return Promise.resolve(true);
  const utterance = createFilipinoUtterance(text, rate);
  if (!utterance) return Promise.resolve(false);
  return new Promise(resolve => {
    const finish = (played: boolean) => {
      options.signal?.removeEventListener('abort', cancel);
      if (cancelActivePlayback === cancel) cancelActivePlayback = null;
      resolve(played);
    };
    const cancel = () => { window.speechSynthesis.cancel(); finish(true); };
    utterance.onend = () => finish(true);
    utterance.onstart = () => options.onStart?.();
    utterance.onerror = () => finish(false);
    if (sequenceId !== undefined) cancelActivePlayback = cancel;
    options.signal?.addEventListener('abort', cancel, { once: true });
    try { window.speechSynthesis.speak(utterance); }
    catch { finish(false); }
  });
}

async function speakItem(text: string, rate: number, sequenceId?: number, options: PlaybackOptions = {}): Promise<void> {
  const url = await resolveTtsAudio(text, rate, options);
  if (options.signal?.aborted || (sequenceId !== undefined && sequenceId !== activeSequenceId)) return;
  let failure = new Error('Hindi ma-load ang tunog. Suriin ang koneksyon at subukan muli.');
  if (url) {
    try { await playAudioAndWait(url, rate, sequenceId, options); return; }
    catch (error) { failure = error as Error; }
  }
  const phonetic = options.mode === 'letter_sound' || options.mode === 'letter_name' || options.mode === 'syllable' || /^(?:[a-zñ]|ng)$/iu.test(text.trim());
  const markedStress = /[\u0300\u0301\u0302]/u.test(text.normalize('NFD'));
  if (!phonetic && !markedStress && await playBrowserAndWait(text, rate, sequenceId, options)) return;
  if (options.reportErrors) throw failure;
}

/** Shared by buttons and automatic feedback. v4 source audio is generated once
 * at its natural rate; normal/slow playback can reuse the same pronunciation. */
export async function resolveTtsAudio(text: string, rate: number, options: PlaybackOptions = {}): Promise<string | null> {
  const mode = options.mode ?? 'auto';
  const cacheKey = JSON.stringify([TTS_AUDIO_CACHE_VERSION, options.publicAccess ? 'public' : 'private', text.trim().normalize('NFC'), mode === 'slow' ? 'normal' : mode]);
  const cached = audioCache.get(cacheKey);
  if (cached) return cached;
  const pending = pendingAudio.get(cacheKey);
  if (pending) return pending;
  const task = (async () => { try {
    const res = await api<{ audioContent: string; speakingRate?: number; pronunciationVersion?: string }>(options.publicAccess ? '/public/tts' : '/tts', { method: 'POST', auth: !options.publicAccess, body: { text, rate, mode } });
    // An older server may return English-style letter names. Do not play or
    // cache old pronunciation audio under the new revision.
    if (res.pronunciationVersion !== TTS_AUDIO_CACHE_VERSION) return null;
    const url = base64ToObjectUrl(res.audioContent);
    if (audioCache.size >= 96) {
      const oldest = audioCache.keys().next().value!;
      const oldUrl = audioCache.get(oldest)!;
      URL.revokeObjectURL?.(oldUrl); audioGenerationRates.delete(oldUrl); audioCache.delete(oldest);
    }
    audioCache.set(cacheKey, url);
    if (res.speakingRate !== undefined) audioGenerationRates.set(url, res.speakingRate);
    return url;
  } catch {
    return null;
  } })();
  pendingAudio.set(cacheKey, task);
  try { return await task; } finally { pendingAudio.delete(cacheKey); }
}

export function ttsGenerationRate(url: string): number | undefined { return audioGenerationRates.get(url); }

/** One synthesis request with the same displayed syllables and real audio timestamps. */
export async function resolveSyllableAudio(text: string, syllables: string[], rate: number): Promise<TimedSyllableAudio | null> {
  if (!syllables.length || syllables.length > 12) return null;
  const key = JSON.stringify([TTS_AUDIO_CACHE_VERSION, text.normalize('NFC'), syllables]);
  const cached = syllableAudioCache.get(key);
  if (cached) return cached;
  const pending = pendingSyllableAudio.get(key);
  if (pending) return pending;
  const task = (async () => { try {
    const result = await api<{audioContent: string; speakingRate?: number; pronunciationVersion?: string; timepoints?: {markName: string; timeSeconds: number}[]}>('/tts', {method:'POST',auth:true,body:{text,syllables,rate,mode:'syllable'}});
    const points = result.timepoints;
    if (result.pronunciationVersion !== TTS_AUDIO_CACHE_VERSION || !result.audioContent || !Array.isArray(points) || points.length !== syllables.length || points.some((point,index) => point.markName !== `s${index}` || !Number.isFinite(point.timeSeconds) || point.timeSeconds < 0 || (index > 0 && point.timeSeconds <= points[index-1].timeSeconds))) return null;
    const url = base64ToObjectUrl(result.audioContent);
    if (result.speakingRate !== undefined) audioGenerationRates.set(url, result.speakingRate);
    if (syllableAudioCache.size >= 96) {
      const oldest = syllableAudioCache.keys().next().value!;
      const oldUrl = syllableAudioCache.get(oldest)!.url;
      URL.revokeObjectURL?.(oldUrl); audioGenerationRates.delete(oldUrl); syllableAudioCache.delete(oldest);
    }
    const audio = {url,timepoints:points.map(point=>point.timeSeconds)};
    syllableAudioCache.set(key,audio);
    return audio;
  } catch { return null; } })();
  pendingSyllableAudio.set(key,task);
  try { return await task; } finally { pendingSyllableAudio.delete(key); }
}

/** Speaks `text` aloud and resolves once playback has finished. `rate` defaults to the
 *  student's saved speed preference (see ttsSettings.ts) when not explicitly overridden. */
export async function playTts(text: string, rate = getTtsRate(), lang = 'fil-PH', options: PlaybackOptions = {}): Promise<void> {
  void lang; // The server always selects the Filipino Cloud TTS voice.
  const effectiveRate = isIsolatedFilipinoVowel(text) ? 1 : rate;
  await speakItem(text, effectiveRate, undefined, options);
}

interface TtsQueueItem {
  text: string;
  rate?: number;
  mode?: FilipinoTtsMode;
}

/** Stop pending and playing feedback before another audio control or the mic. */
export function stopTtsPlayback(): void {
  activeSequenceId += 1;
  cancelActivePlayback?.();
}

/** Speaks each item in order, waiting for one to finish before starting the next. */
export async function playTtsSequence(items: (string | TtsQueueItem)[], lang = 'fil-PH', options: PlaybackOptions = {}): Promise<boolean> {
  const sequenceId = ++activeSequenceId;
  cancelActivePlayback?.();
  let started = false;
  const onStart = () => { if (!started) { started = true; options.onStart?.(); } };
  for (const item of items) {
    if (options.signal?.aborted || sequenceId !== activeSequenceId) return false;
    const { text, rate = getTtsRate(), mode = options.mode } = typeof item === 'string' ? { text: item } : item;
    const effectiveRate = isIsolatedFilipinoVowel(text) ? 1 : rate;
    void lang;
    await speakItem(text, effectiveRate, sequenceId, { ...options, mode, onStart });
  }
  return !options.signal?.aborted && sequenceId === activeSequenceId;
}
