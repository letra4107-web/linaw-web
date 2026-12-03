import { getSyllableParts } from './practiceSyllables';
import { groupSyllables } from './groupSyllables';

export type ReadingGroup = {word: string; parts: string[]; firstIndex: number};
/** Keep the existing, reviewed syllable order and split requests on word boundaries. */
export function readingGroups(text: string, curated?: string | null): ReadingGroup[] {
  const syllables = getSyllableParts(text, curated);
  const groups = groupSyllables(text, syllables);
  if (!groups) return [];
  return groups.map(group => ({word: group.word, parts: group.parts.map(part => part.text), firstIndex: group.parts[0].index}));
}
