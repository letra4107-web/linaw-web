import { getSyllableParts } from './practiceSyllables';
// Keep legacy callers on the same Filipino boundaries as the visible guides.
export function syllabifyWord(word: string): string[] {
  return getSyllableParts(word).map(part => part.toLocaleLowerCase('fil-PH'));
}
