import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {loadTs} from './helpers/load-ts.mjs';
const require=createRequire(import.meta.url);
const syllables=loadTs('src/lib/practiceSyllables.ts');
const kwf={KWF_STRESS:require('../server/lib/kwfStressIndex.json')};
const {stressWords,hasStressGuide}=loadTs('src/lib/wordStress.ts',{'./practiceSyllables':syllables,'../../server/lib/kwfStressIndex.json':kwf.KWF_STRESS});
const {readingFeedbackForLevel}=loadTs('src/lib/feedbackMessages.ts');
test('homographs keep identical base letters but distinct visible stress and syllables',()=>{
 const [first,second]=stressWords('búkas bukás');
 assert.equal(first.stressIndex,0);assert.equal(second.stressIndex,1);assert.equal(first.parts.join(''),'búkas');assert.equal(second.parts.join(''),'bukás');
});
test('grave and circumflex follow Filipino stress conventions; unknown words are not guessed',()=>{
 assert.equal(stressWords('batà')[0].stressIndex,0);
 assert.equal(stressWords('basâ')[0].stressIndex,1);
 assert.equal(stressWords('bata')[0].stressIndex,0);
 assert.equal(stressWords('salita')[0].stressIndex,null);
});
test('stress guide preserves punctuation, case and decomposed accents',()=>{
 const value=stressWords('“Bu\u0301kas, bukás!”');
 assert.equal(value.map(w=>w.prefix+w.parts.join('')+w.suffix).join(''),'“Búkas, bukás!”');
 assert.equal(value[0].stressIndex,0);
});
test('reviewed Tagalog words show their marked stress without changing their spelling',()=>{
 for(const [word,index] of [['ubo',0],['anak',0],['mani',1],['mais',1],['UBO',0],['ANAK',0],['MANI',1],['MAIS',1]]){const result=stressWords(word)[0];assert.equal(result.stressIndex,index);assert.equal(result.parts.join('').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fil-PH'),word.toLocaleLowerCase('fil-PH'));assert.equal(hasStressGuide(word),true);}
 assert.equal(hasStressGuide('salita'),false);
});
test('KWF-reviewed curriculum words show a valid stressed syllable',()=>{
 const words=Object.keys(kwf.KWF_STRESS);
 assert.ok(words.length>450);
 for(const word of words){const result=stressWords(word)[0];assert.ok(result.stressIndex!==null,word);assert.ok(result.stressIndex>=0&&result.stressIndex<result.parts.length,word);assert.equal(hasStressGuide(word),true,word);}
 for(const [word,index] of [['ubo',0],['anak',0],['mais',1]])assert.equal(stressWords(word)[0].stressIndex,index);
});
test('praise changes with level and a partial transcript is never described as fully correct',()=>{
 for(const level of ['Beginner','Intermediate','Advanced']){
  assert.notEqual(readingFeedbackForLevel(99,level),readingFeedbackForLevel(100,level));
  assert.ok(readingFeedbackForLevel(40,level).length>10);
 }
 assert.notEqual(readingFeedbackForLevel(100,'Beginner'),readingFeedbackForLevel(100,'Advanced'));
});
