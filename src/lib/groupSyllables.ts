/** Group display syllables by their original word without changing audio indices. */
export function groupSyllables(text: string, syllables: string[]) {
  const words = Array.from(text.matchAll(/\p{L}[\p{L}\p{M}]*(?:[-'’]\p{L}[\p{L}\p{M}]*)*/gu));
  const normalize = (value: string) => value.normalize('NFC').toLocaleLowerCase('fil-PH').replaceAll('-', '').replace(/^mga$/, 'manga');
  let offset = 0;
  const groups: { word: string; suffix: string; parts: { text: string; index: number }[] }[] = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i][0];
    const parts: { text: string; index: number }[] = [];
    let combined = '';
    while (offset < syllables.length && normalize(combined).length < normalize(word).length) {
      parts.push({ text: syllables[offset], index: offset });
      combined += syllables[offset++];
    }
    if (normalize(combined) !== normalize(word)) return null;
    const end = (words[i].index ?? 0) + word.length;
    const next = words[i + 1]?.index ?? text.length;
    groups.push({ word, suffix: text.slice(end, next).trim(), parts });
  }
  return groups.length && offset === syllables.length ? groups : null;
}
