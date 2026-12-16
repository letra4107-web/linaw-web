import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {loadTs} from './helpers/load-ts.mjs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
const {syllabifyWord:serverParts}=require('../server/lib/syllabify');
const {getSyllableParts,syllabifyText}=loadTs('src/lib/practiceSyllables.ts');
const {groupSyllables}=loadTs('src/lib/groupSyllables.ts');
const {SyllableKaraokeText}=loadTs('src/components/SyllableKaraokeText.tsx',{'../lib/groupSyllables':{groupSyllables},'../lib/wordStress':loadTs('src/lib/wordStress.ts',{'./practiceSyllables':{getSyllableParts}})});
const words=require('./fixtures/filipino-curriculum-words.json');
// References: https://www.deped.gov.ph/wp-content/uploads/2006/10/DO_s2006_42.pdf
// https://kwfdiksiyonaryo.ph/gabay.php (NG and syllable-marked Filipino headwords).
const examples={
  "kompyuter": "kom-pyu-ter",
  "bata": "ba-ta",
  "Buko": "Bu-ko",
  "paaralan": "pa-a-ra-lan",
  "maaari": "ma-a-a-ri",
  "buo": "bu-o",
  "tao": "ta-o",
  "kaibigan": "ka-i-bi-gan",
  "ngipin": "ngi-pin",
  "ngayon": "nga-yon",
  "langaw": "la-ngaw",
  "ilaw": "i-law",
  "langgam": "lang-gam",
  "mangga": "mang-ga",
  "sanga": "sa-nga",
  "bangin": "ba-ngin",
  "bangko": "bang-ko",
  "palengke": "pa-leng-ke",
  "katarungan": "ka-ta-ru-ngan",
  "kapangyarihan": "ka-pang-ya-ri-han",
  "aklat": "ak-lat",
  "aklatan": "ak-la-tan",
  "bulaklak": "bu-lak-lak",
  "maikli": "ma-ik-li",
  "biglang": "big-lang",
  "taglay": "tag-lay",
  "maglaro": "mag-la-ro",
  "naglakad": "nag-la-kad",
  "naglalaro": "nag-la-la-ro",
  "naglilinis": "nag-li-li-nis",
  "magluto": "mag-lu-to",
  "paglalaro": "pag-la-la-ro",
  "tagapaglingkod": "ta-ga-pag-ling-kod",
  "pinagplanuhang": "pi-nag-pla-nu-hang",
  "napagplanuhang": "na-pag-pla-nu-hang",
  "libro": "li-bro",
  "plato": "pla-to",
  "problema": "pro-ble-ma",
  "plantsa": "plan-tsa",
  "kutsara": "kut-sa-ra",
  "eskwela": "es-kwe-la",
  "eksperimento": "eks-pe-ri-men-to",
  "transportasyon": "trans-por-tas-yon",
  "prinsesang": "prin-se-sang",
  "pagkakaibigan": "pag-ka-ka-i-bi-gan",
  "mga": "ma-nga",
  "mani": "ma-ni",
  "mais": "ma-is",
  "nag-aaral": "nag-a-a-ral",
  "pag-ibig": "pag-i-big",
  "araw-araw": "a-raw-a-raw",
  "kulay-abo": "ku-lay-a-bo",
  "bata't": "ba-ta't",
  "Áso": "Á-so"
};
test('rendered guides put hyphens within words and preserve spaces between words',()=>{
 const text='Buko at ube.';
 const html=renderToStaticMarkup(createElement(SyllableKaraokeText,{text,syllables:getSyllableParts(text),activeIndex:2}));
 assert.equal(html.replace(/<[^>]*>/g,''),'Bu-ko at u-be.');
 assert.match(html,/data-active="true"/);
 const stressHtml=renderToStaticMarkup(createElement(SyllableKaraokeText,{text:'mani at mais',syllables:getSyllableParts('mani at mais'),activeIndex:null}));
 assert.equal((stressHtml.match(/data-stressed="true"/g)||[]).length,2);
 const fallback=renderToStaticMarkup(createElement(SyllableKaraokeText,{text,syllables:['mali'],activeIndex:null}));
 assert.equal(fallback.replace(/<[^>]*>/g,''),text);
});
test('Filipino words retain vowel nuclei, NG, native prefixes and reviewed borrowed clusters',()=>{
 for(const [word,expected] of Object.entries(examples)){
  assert.equal(syllabifyText(word),expected,word);
  assert.equal(serverParts(word).join('-'),expected.toLocaleLowerCase('fil-PH'),word);
 }
});
test('all current curriculum words reconstruct without consonant-only invented syllables',()=>{
 for(const word of words){
  const parts=Array.from(getSyllableParts(word)),expected=word==='mga'?'manga':word;
  assert.equal(parts.join(''),expected,word);
  assert.deepEqual(serverParts(word),parts.map(part=>part.toLocaleLowerCase('fil-PH')),word);
  if(/[aeiou]/iu.test(word.normalize('NFD'))){
   for(const part of parts)assert.equal((part.normalize('NFD').match(/[aeiou]/giu)||[]).length,1,word+': '+part);
  }
  assert.ok(!/n\|g/i.test(parts.join('|')),word+': broken NG');
 }
});
test('stale stored hyphenation cannot override a valid word or detach its final NG',()=>{
 for(const [word,hint,expected] of [
  ['palengke','pa-le-ngke','pa-leng-ke'],
  ['kalakasang-militar','ka-la-ka-sa-ng-mi-li-tar','ka-la-ka-sang-mi-li-tar'],
  ['kapangyarihan','ka-pa-ngya-ri-han','ka-pang-ya-ri-han'],
  ['bata','bat-a','ba-ta'],
 ])assert.equal(getSyllableParts(word,hint).join('-'),expected);
});
test('sentences retain spaces, punctuation, contractions and compound boundaries',()=>{
 const text='“Buko at ube.” Mga bata\'t mag-aaral, tara!';
 assert.equal(syllabifyText(text),'“Bu-ko at u-be.” Ma-nga ba-ta\'t mag-a-a-ral, ta-ra!');
 assert.equal(syllabifyText('  Buko\n at ube.  '),'  Bu-ko\n at u-be.  ');
 for(const source of [text,'pag-asa at araw-araw','MGA bata.',"bata't guro"]){
  const groups=groupSyllables(source,getSyllableParts(source));
  assert.ok(groups,source);
  assert.equal(groups.flatMap(group=>group.parts).length,getSyllableParts(source).length);
 }
});
