import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const syllables=loadTs('src/lib/practiceSyllables.ts');
const {stressWords,hasStressGuide}=loadTs('src/lib/wordStress.ts',{'./practiceSyllables':syllables});
const {readingFeedbackForLevel}=loadTs('src/lib/feedbackMessages.ts');
test('homographs keep identical base letters but distinct visible stress and syllables',()=>{
 const [first,second]=stressWords('búkas bukás');
 assert.equal(first.stressIndex,0);assert.equal(second.stressIndex,1);assert.equal(first.parts.join(''),'búkas');assert.equal(second.parts.join(''),'bukás');
});
test('grave and circumflex follow Filipino stress conventions; unmarked words are not guessed',()=>{
 assert.equal(stressWords('batà')[0].stressIndex,0);
 assert.equal(stressWords('basâ')[0].stressIndex,1);
 assert.equal(stressWords('bata')[0].stressIndex,null);
});
test('stress guide preserves punctuation, case and decomposed accents',()=>{
 const value=stressWords('“Bu\u0301kas, bukás!”');
 assert.equal(value.map(w=>w.prefix+w.parts.join('')+w.suffix).join(''),'“Búkas, bukás!”');
 assert.equal(value[0].stressIndex,0);
});
test('reviewed Tagalog words show final stress without changing their spelling',()=>{
 for(const word of ['mani','mais','MANI','MAIS']){const result=stressWords(word)[0];assert.equal(result.stressIndex,1);assert.equal(result.parts.join('').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fil-PH'),word.toLocaleLowerCase('fil-PH'));assert.equal(hasStressGuide(word),true);}
 assert.equal(hasStressGuide('salita'),false);
});
test('praise changes with level and a partial transcript is never described as fully correct',()=>{
 for(const level of ['Beginner','Intermediate','Advanced']){
  assert.notEqual(readingFeedbackForLevel(99,level),readingFeedbackForLevel(100,level));
  assert.ok(readingFeedbackForLevel(40,level).length>10);
 }
 assert.notEqual(readingFeedbackForLevel(100,'Beginner'),readingFeedbackForLevel(100,'Advanced'));
});
