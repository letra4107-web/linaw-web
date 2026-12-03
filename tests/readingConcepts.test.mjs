import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {readingConcepts}=loadTs('src/lib/readingConcepts.ts');
const {moduleItemArt}=loadTs('src/lib/modulePresentation.ts');

test('pictures identify the actual concrete words in each reading target',()=>{
 for(const [text,words] of [
  ['Buo ang kubo.',['kubo']], ['Ang baka ko.',['baka']],
  ['Buko at ube.',['buko','ube']], ['Kubo ba o kabibi?',['kubo','kabibi']],
  ['Ang lola at ang lolo.',['lola','lolo']], ['Malinis ang mesa.',['mesa']],
  ['Si Mila ay may aklat.',['aklat']], ['Wala ang pera ko.',[]], ['Walang bata sa kubo.',[]], ['Hindi nakita ang aso.',[]], ['Puno ng tawa.',[]],
 ]) assert.deepEqual(Array.from(readingConcepts(text),v=>v.word),words,text);
});
test('every mapped concept resolves to an existing picture or a valid new sprite',()=>{
 for(const text of ['kubo baka buko ube kabibi lola lolo apo pera ina mangga susi mesa guro bato puno kusina yoyo bata aklat lapis halaman'].flatMap(s=>s.split(' '))){
  const [concept]=readingConcepts(text);assert.ok(concept,text);
  if(concept.custom!==undefined)assert.ok(concept.custom>=0&&concept.custom<9,text);
  else assert.ok(moduleItemArt(concept.word==='aklat'?'libro':concept.word,'word').picture,text);
 }
});
