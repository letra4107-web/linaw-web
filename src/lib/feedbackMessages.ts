export type ReadingBand = 'Beginner' | 'Intermediate' | 'Advanced';
export type ReadingDifficulty = 'easy' | 'moderate' | 'hard' | 'very-hard';
export interface ReadingFeedbackContext {
  gradeLevel?: number | null;
  correct?: boolean | null;
  difficulty?: ReadingDifficulty | ReadingBand | string | null;
  previousAccuracy?: number | null;
  completed?: boolean;
  repeatedErrors?: number;
}

const CORRECT_BY_GRADE: Record<ReadingBand, string[]> = {
  Beginner: ['Magaling!', 'Tama ang basa mo!', 'Mahusay!', 'Ang galing mo!', 'Tama ang sagot mo!', 'Maganda ang pagbigkas mo!'],
  Intermediate: ['Mahusay ang iyong pagbasa!', 'Tama ang iyong pagbigkas.', 'Maganda ang iyong pagsisikap!', 'Nakuha mo ang tamang sagot.', 'Maayos ang iyong pagbabasa.', 'Ipagpatuloy mo lang!'],
  Advanced: ['Mahusay ang iyong pagbabasa!', 'Tama at malinaw ang iyong pagbigkas.', 'Malinaw ang iyong pagbasa.', 'Maayos ang pagkakabasa mo.', 'Ipinakita mo ang iyong natutuhan.', 'Ipagpatuloy ang iyong pag-unlad!'],
};
const INCORRECT_BY_GRADE: Record<ReadingBand, string[]> = {
  Beginner: ['Subukan mo ulit!', "Ayos lang, kaya mo 'yan!", 'Basahin natin ulit!', 'Tingnan natin ang tamang tunog.', 'Huwag mag-alala, subukan natin muli!'],
  Intermediate: ['Maaari mo pang subukan.', 'Basahin muli ang salita.', 'Tingnan natin kung saan ka nahirapan.', 'Ayos lang magkamali, matututo ka rin.', 'Patuloy lang sa pagsasanay!'],
  Advanced: ['Suriin muli ang iyong sagot.', 'Maaari mo pang pagbutihin ang iyong pagbasa.', 'Balikan ang tamang pagbigkas.', 'May pagkakataon ka pang matuto.', 'Magpatuloy sa pagsasanay!'],
};
const DIFFICULTY_FEEDBACK: Record<ReadingDifficulty, { correct: string[]; incorrect: string[] }> = {
  easy: { correct: ['Madali mong nabasa ang salita.'], incorrect: ['Basahin natin nang dahan-dahan.'] },
  moderate: { correct: ['Nalampasan mo ang hamon.'], incorrect: ['Balikan natin ang ilang tunog.'] },
  hard: { correct: ['Mahusay mong nabasa ang mahirap na salita.'], incorrect: ['Magaling sa pagsubok. Sanayin pa natin ang salita.'] },
  'very-hard': { correct: ['Mahusay mong nabasa ang mahirap na bahagi.'], incorrect: ['Ayos lang magkamali. Bawat pagsubok ay tulong sa pagkatuto.'] },
};
const IMPROVEMENT_MESSAGES: Record<ReadingBand, string[]> = {
  Beginner: ['Mas gumaganda na ang pagbasa mo!'],
  Intermediate: ['Mas gumaganda na ang iyong pagbabasa!'],
  Advanced: ['May pag-unlad sa iyong pagbabasa!'],
};
const REPEATED_ERROR_MESSAGES: Record<ReadingBand, string[]> = {
  Beginner: ['Balikan natin ang salitang ito at subukan muli.'],
  Intermediate: ['Balikan natin ang salitang ito at sanayin ang bigkas.'],
  Advanced: ['Suriing muli ang bigkas ng salitang ito.'],
};
const COMPLETED_MESSAGES: Record<ReadingBand, { correct: string[]; incorrect: string[] }> = {
  Beginner: { correct: ['Mahusay! Natapos mo ang gawain.'], incorrect: ['Natapos mo ang gawain. Balikan natin ang mga salitang kailangan pang sanayin.'] },
  Intermediate: { correct: ['Mahusay! Natapos mo ang pagsasanay.'], incorrect: ['Natapos mo ang pagsasanay. Balikan natin ang mga salitang kailangan pang sanayin.'] },
  Advanced: { correct: ['Mahusay! Natapos mo ang gawain.'], incorrect: ['Natapos mo ang gawain. Suriin muli ang mga salitang kailangan pang sanayin.'] },
};
const previousByPool = new Map<string, string>();

export function readingBandForGrade(gradeLevel?: number | null): ReadingBand {
  if (typeof gradeLevel !== 'number' || !Number.isFinite(gradeLevel)) return 'Beginner';
  if (gradeLevel <= 2) return 'Beginner';
  if (gradeLevel <= 4) return 'Intermediate';
  return 'Advanced';
}

function difficultyBand(value?: string | null): ReadingDifficulty | null {
  if (!value) return null;
  const normalized = value.toLocaleLowerCase('en').replace(/[ _]+/gu, '-');
  if (['easy', 'beginner', 'panimula'].includes(normalized)) return 'easy';
  if (['moderate', 'intermediate', 'katamtaman'].includes(normalized)) return 'moderate';
  if (['hard', 'advanced', 'mahirap'].includes(normalized)) return 'hard';
  if (['very-hard', 'veryhard', 'napakahirap'].includes(normalized)) return 'very-hard';
  return null;
}

export function randomFrom(list: string[], poolKey = list.join('\u0000')): string {
  if (!list.length) return '';
  const previous = previousByPool.get(poolKey);
  const available = list.length > 1 ? list.filter(message => message !== previous) : list;
  const message = available[Math.floor(Math.random() * available.length)];
  previousByPool.set(poolKey, message);
  return message;
}

export function readingFeedbackBand(accuracy: number, correct?: boolean): string {
  if (correct === false) {
    if (accuracy >= 75) return 'Malapit na';
    if (accuracy >= 50) return 'Patuloy sa pagsasanay';
    return 'Kaya mo ito';
  }
  if (accuracy >= 90) return 'Napakahusay';
  if (accuracy >= 75) return 'Mahusay';
  if (accuracy >= 50) return 'Magandang pagsisikap';
  if (accuracy >= 25) return 'Ipagpatuloy ang pagsasanay';
  return 'Kaya mo ito';
}

export function readingFeedbackMessage(accuracy: number, context: ReadingFeedbackContext = {}): string {
  return readingFeedbackForLevel(accuracy, context.gradeLevel == null ? 'Beginner' : String(context.gradeLevel), context);
}

export function readingFeedbackForLevel(accuracy: number, levelOrGrade: string | number, context: ReadingFeedbackContext = {}): string {
  const parsedGrade = typeof levelOrGrade === 'number' ? levelOrGrade : /^\d+$/u.test(levelOrGrade) ? Number(levelOrGrade) : null;
  const levelName = typeof levelOrGrade === 'string' ? levelOrGrade : '';
  const band = context.gradeLevel != null ? readingBandForGrade(context.gradeLevel) : parsedGrade == null ? (['Beginner', 'Intermediate', 'Advanced'].includes(levelName) ? levelName as ReadingBand : readingBandForGrade()) : readingBandForGrade(parsedGrade);
  const correct = context.correct ?? accuracy >= 90;
  const poolKey = `${band}|${correct ? 'correct' : 'incorrect'}|${difficultyBand(context.difficulty) || 'general'}|${context.completed ? 'complete' : 'ongoing'}|${(context.repeatedErrors ?? 0) >= 2 ? 'repeat' : 'new'}|${Number.isFinite(context.previousAccuracy) && accuracy > (context.previousAccuracy as number) ? 'improved' : 'same'}`;

  if (context.completed) return randomFrom(COMPLETED_MESSAGES[band][correct ? 'correct' : 'incorrect'], `${poolKey}|completed`);
  if (Number.isFinite(context.previousAccuracy) && accuracy > (context.previousAccuracy as number)) return randomFrom(IMPROVEMENT_MESSAGES[band], `${poolKey}|improvement`);
  if (!correct && (context.repeatedErrors ?? 0) >= 2) return randomFrom(REPEATED_ERROR_MESSAGES[band], `${poolKey}|repeat`);

  const difficulty = difficultyBand(context.difficulty);
  const messages = [...(correct ? CORRECT_BY_GRADE[band] : INCORRECT_BY_GRADE[band])];
  if (difficulty) messages.push(...DIFFICULTY_FEEDBACK[difficulty][correct ? 'correct' : 'incorrect']);
  return randomFrom(messages, poolKey);
}

// Backward-compatible exports for existing screens and integrations.
export const CORRECT_MESSAGES = CORRECT_BY_GRADE.Beginner;
export const MINOR_MISTAKE_MESSAGES = INCORRECT_BY_GRADE.Intermediate;
export const MANY_MISTAKE_MESSAGES = INCORRECT_BY_GRADE.Beginner;
export const ENCOURAGE_MESSAGES = MANY_MISTAKE_MESSAGES;
