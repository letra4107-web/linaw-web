import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';

test('practice uses reviewed curriculum splits and preserves Filipino NG',()=>{
 const {getSyllableParts}=loadTs('src/lib/practiceSyllables.ts');
 const parts=(word,curated)=>Array.from(getSyllableParts(word,curated));
 assert.deepEqual(parts('Langaw'),['La','ngaw']);
 assert.deepEqual(parts('mangga'),['mang','ga']);
 assert.deepEqual(parts('libro'),['li','bro']);
 assert.deepEqual(parts('nagbasa','nag-ba-sa'),['nag','ba','sa']);
 assert.deepEqual(parts('sanga','san-ga'),['sa','nga']);
});

test('timed syllable audio requests one recording, shares cache and rejects mismatched timings',async()=>{
 let calls=0,invalid=false;
 const player=loadTs('src/lib/ttsPlayer.ts',{
  './api':{api:async(_path,options)=>{calls++;assert.deepEqual(JSON.parse(JSON.stringify(options.body.syllables)),['ba','ta']);return {audioContent:'YQ==',speakingRate:1,pronunciationVersion:'fil-phonetics-v13',timepoints:invalid?[{markName:'s0',timeSeconds:0}]:[{markName:'s0',timeSeconds:0},{markName:'s1',timeSeconds:.4}]};}},
  './ttsSettings':{getTtsRate:()=>1},'./filipinoVoice':{},
 },{URL:{createObjectURL:()=>`blob:${calls}`},atob,Blob});
 const [first,second]=await Promise.all([player.resolveSyllableAudio('bata',['ba','ta'],1),player.resolveSyllableAudio('bata',['ba','ta'],.75)]);
 assert.equal(calls,1);assert.equal(first.url,second.url);assert.deepEqual(Array.from(first.timepoints),[0,.4]);
 invalid=true;assert.equal(await player.resolveSyllableAudio('Bata',['ba','ta'],1),null);assert.equal(calls,2);
});
