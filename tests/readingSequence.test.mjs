import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const syllables=loadTs('src/lib/practiceSyllables.ts');
const grouping=loadTs('src/lib/groupSyllables.ts');
const {readingGroups}=loadTs('src/lib/readingSequence.ts',{'./practiceSyllables':syllables,'./groupSyllables':grouping});
test('plans word-boundary syllable requests with stable highlight positions',()=>{
 const groups=readingGroups('Buo ang kubo.');
 assert.deepEqual(JSON.parse(JSON.stringify(groups)),[
  {word:'Buo',parts:['Bu','o'],firstIndex:0},
  {word:'ang',parts:['ang'],firstIndex:2},
  {word:'kubo',parts:['ku','bo'],firstIndex:3},
 ]);
});
