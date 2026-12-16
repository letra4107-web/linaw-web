import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';

test('normal reading defaults to 1x and the dedicated slow speed is 0.75x, even for legacy defaults',()=>{
 const settings=loadTs('src/lib/readingAssistantSettings.ts');
 assert.equal(settings.getReadingAssistantSettings().defaultReadingRate,1);
 assert.equal(settings.getReadingAssistantSettings().slowReadingRate,.75);
 settings.setReadingAssistantSettings({defaultReadingRate:.5,slowReadingRate:.4,feedbackAutoPlay:false});
 assert.equal(settings.getReadingAssistantSettings().defaultReadingRate,1);
 assert.equal(settings.getReadingAssistantSettings().slowReadingRate,.75);
 assert.equal(settings.getReadingAssistantSettings().feedbackAutoPlay,false);
 settings.setReadingAssistantSettings({defaultReadingRate:.8,slowReadingRate:.5});
 assert.equal(settings.getReadingAssistantSettings().defaultReadingRate,.8);
 assert.equal(settings.getReadingAssistantSettings().slowReadingRate,.5);
});

test('new web speed preferences start at 1x, retain explicit choices, and compensate for source speed',()=>{
 const values=new Map([['linaw-tts-rate-v3','0.5']]);
 const window={localStorage:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)},dispatchEvent(){}};
 const settings=loadTs('src/lib/ttsSettings.ts',{'./readingAssistantSettings':{getReadingAssistantSettings:()=>({defaultReadingRate:1})}},{window,CustomEvent:class {}});
 assert.equal(settings.getTtsRate(),1);
 settings.setTtsRate(.75);assert.equal(settings.getTtsRate(),.75);
 settings.setTtsRate(1.2);assert.equal(settings.getTtsRate(),1.2);
 assert.equal(settings.getTtsPlaybackRate(1,1),1);
 assert.equal(settings.getTtsPlaybackRate(.75,1),.75);
 assert.equal(settings.getTtsPlaybackRate(1,.7),1/.7);
});
