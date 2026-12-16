const rules = require('./filipino-syllable-rules.json');
// Server counterpart of the display parser; corpus tests require parity.
const plain = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fil-PH');
const isVowel = (value) => /^[aeiou]$/u.test(plain(value));
const WORD = /\p{L}[\p{L}\p{M}]*(?:['’]\p{L}[\p{L}\p{M}]*)*/gu;
const onsets = new Set(rules.onsets);
const reviewed = rules.reviewed;

function segment(input) {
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
  const parts = [];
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


function syllabifyWord(text = '') { return (String(text).match(WORD) || []).flatMap(segment).map(part => part.toLocaleLowerCase('fil-PH')); }
module.exports = { syllabifyWord };
