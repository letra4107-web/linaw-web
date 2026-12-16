import rules from '../../server/lib/filipino-syllable-rules.json';

// One display rule for every reading guide. Never rewrite targets used for grading.
const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fil-PH');
const isVowel = (value: string) => /^[aeiou]$/u.test(plain(value));
const WORD = /\p{L}[\p{L}\p{M}]*(?:['’]\p{L}[\p{L}\p{M}]*)*/gu;
const onsets = new Set(rules.onsets);
const reviewed: Record<string, string[]> = rules.reviewed;

function segment(input: string): string[] {
  const word = input.normalize('NFC');
  const key = plain(word);
  if (Object.hasOwn(reviewed, key)) {
    // MGA is a spelling abbreviation; its reading guide is ma-nga.
    if (key === 'mga') return /^[A-Z]+$/.test(word) ? ['MA','NGA'] : /^[A-Z]/.test(word) ? ['Ma','nga'] : ['ma','nga'];
    let offset = 0;
    return reviewed[key].map(part => { const value = word.slice(offset, offset + part.length); offset += part.length; return value; });
  }
  // Preserve native prefix/root boundaries: mag-la-ro, never ma-gla-ro.
  const prefix = rules.prefixes.find(part => key.startsWith(part) && key.length > part.length && !isVowel(key[part.length]));
  if (prefix) return [...segment(word.slice(0, prefix.length)), ...segment(word.slice(prefix.length))];
  const tokens = word.match(/ng|[\s\S]/giu) || [];
  const parts: string[] = [];
  let start = 0;
  while (start < tokens.length) {
    let vowel = start;
    while (vowel < tokens.length && !isVowel(tokens[vowel])) vowel++;
    if (vowel === tokens.length) {
      const tail = tokens.slice(start).join('');
      if (parts.length) parts[parts.length - 1] += tail; else parts.push(tail);
      break;
    }
    let next = vowel + 1;
    while (next < tokens.length && !isVowel(tokens[next])) next++;
    if (next === tokens.length) { parts.push(tokens.slice(start).join('')); break; }
    const between = tokens.slice(vowel + 1, next);
    const onset = between.length === 0 ? 0 : onsets.has(plain(between.slice(-2).join(''))) ? 2 : 1;
    const boundary = next - onset;
    parts.push(tokens.slice(start, boundary).join(''));
    start = boundary;
  }
  return parts;
}

// Legacy database hints contain errors such as ka-la-ka-sa-ng. A stale hint must
// not override the canonical rules or introduce a consonant-only syllable.
export function getSyllableParts(text = '', _curated?: string | null): string[] {
  return (text.match(WORD) || []).flatMap(segment);
}
export function syllabifyWord(input = ''): { syllables: string[]; display: string } {
  const text = String(input).trim();
  return { syllables: getSyllableParts(text), display: text.replace(WORD, word => segment(word).join('-')) };
}
export const syllabifyText = (text?: string) => String(text || '').replace(WORD, word => segment(word).join('-'));
export default syllabifyText;
