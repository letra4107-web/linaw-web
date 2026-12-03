/** Pictures label concrete words in the passage, not claims about the entire scene. */
const CONCEPTS: Array<{word:string; aliases?:string[]; custom?:number}> = [
 {word:'kubo'}, {word:'baka',custom:0}, {word:'buko'}, {word:'ube',custom:1}, {word:'kabibi',custom:2},
 {word:'lola',custom:4}, {word:'lolo',custom:3}, {word:'apo',custom:5}, {word:'pera',custom:6},
 {word:'ina',aliases:['nanay'],custom:7}, {word:'mangga',custom:8}, {word:'susi'}, {word:'mesa'},
 {word:'guro'}, {word:'bato'}, {word:'puno'}, {word:'kusina'}, {word:'yoyo'},
 {word:'bata'}, {word:'aklat',aliases:['libro']}, {word:'lapis'}, {word:'halaman'},
];
export type ReadingConcept = { word:string; custom?:number };
export function readingConcepts(text:string):ReadingConcept[] {
 const value=text.toLocaleLowerCase('fil-PH').normalize('NFC');
 // A visible object would contradict a sentence about that object being absent.
 if (/\b(?:wala|walang|hindi)\b/u.test(value)) return [];
 const found=CONCEPTS.flatMap(entry=>{
  // In “puno ng tawa”, puno means full, rather than a tree.
  if (entry.word === 'puno' && /(?<![\p{L}])puno\s+ng(?![\p{L}])/u.test(value)) return [];
  const names=[entry.word,...(entry.aliases||[])];
  const positions=names.map(name=>value.search(new RegExp(`(?<![\\p{L}])${name}(?![\\p{L}])`,'u'))).filter(i=>i>=0);
  return positions.length?[{word:entry.word,custom:entry.custom,position:Math.min(...positions)}]:[];
 });
 return found.sort((a,b)=>a.position-b.position).slice(0,2).map(({word,custom})=>({word,custom}));
}
