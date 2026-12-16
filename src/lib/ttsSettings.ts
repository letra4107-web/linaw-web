// Shared, persisted "how fast should the app read to me" preference. Read by
// TTSButton and playTts/playTtsSequence as their default rate whenever a
// caller doesn't explicitly pass its own. Version 4 resets the former 0.5x
// default; any subsequently selected learner preference is still respected.
import { getReadingAssistantSettings } from './readingAssistantSettings';
const STORAGE_KEY = 'linaw-tts-rate-v4';
const RATE_CHANGE_EVENT = 'linaw-tts-rate-change';
export const DEFAULT_TTS_RATE = 1;
const MIN_TTS_RATE = 0.4;
const MAX_TTS_RATE = 1.2;
const ELEVENLABS_MIN_GENERATION_RATE = 0.7;

export function isIsolatedFilipinoVowel(text: string): boolean {
  return /^[aeiou]$/iu.test(text.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
}

// Respect the actual source rate supplied by the server, including the
// earlier curated 0.7x recording. v4 audio is generated at 1x.
export function getTtsPlaybackRate(rate: number, recordedRate?: number): number {
  const generatedRate = recordedRate !== undefined && Number.isFinite(recordedRate) && recordedRate >= 0.4 && recordedRate <= 1.2 ? recordedRate : Math.max(ELEVENLABS_MIN_GENERATION_RATE, Math.min(MAX_TTS_RATE, rate));
  // Legacy reviewed clips can be encoded at 0.7x. Normalize those clips to
  // the requested speed; the requested rate remains the source of truth for
  // the normal and slow buttons.
  return rate / generatedRate;
}

export function getTtsRate(): number {
  if (typeof window === 'undefined') return getReadingAssistantSettings().defaultReadingRate;
  const stored = Number(window.localStorage.getItem(STORAGE_KEY));
  if (!Number.isFinite(stored) || stored < MIN_TTS_RATE || stored > MAX_TTS_RATE) return getReadingAssistantSettings().defaultReadingRate;
  return stored;
}

export function setTtsRate(rate: number): void {
  if (typeof window === 'undefined') return;
  const clamped = Math.min(MAX_TTS_RATE, Math.max(MIN_TTS_RATE, rate));
  window.localStorage.setItem(STORAGE_KEY, String(clamped));
  window.dispatchEvent(new CustomEvent(RATE_CHANGE_EVENT, { detail: clamped }));
}

export function onTtsRateChange(callback: (rate: number) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => callback((e as CustomEvent<number>).detail);
  window.addEventListener(RATE_CHANGE_EVENT, handler);
  return () => window.removeEventListener(RATE_CHANGE_EVENT, handler);
}

export const TTS_RATE_PRESETS: { value: number; label: string; icon: string }[] = [
  { value: 0.75, label: 'Mabagal', icon: '🐢' },
  { value: 1, label: 'Normal', icon: '🚶' },
  { value: 1.2, label: 'Mabilis', icon: '🐇' },
];
