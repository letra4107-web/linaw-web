import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';

function harness({response={transcript:'Mmm.'},permissionError=false}={}){
 const events=[],results=[],errors=[],tracks=[{stopped:false,stop(){this.stopped=true;}}],calls=[];let resolve;
 class Recorder{
  static isTypeSupported(type){return type.startsWith('audio/webm');}
  constructor(_stream,options){this.mimeType=options.mimeType;this.state='inactive';}
  start(){this.state='recording';}
  stop(){this.state='inactive';this.ondataavailable?.({data:new Blob([new Uint8Array(300)])});this.onstop?.();}
 }
 const service=loadTs('src/lib/phoneticRecognition.ts',{'./api':{api:async(path,options)=>{calls.push({path,body:options.body});return response;}}},{
  MediaRecorder:Recorder,navigator:{mediaDevices:{getUserMedia:async()=>{if(permissionError)throw Object.assign(new Error(),{name:'NotAllowedError'});return {getTracks:()=>tracks};}}},
  Blob,Uint8Array,btoa,setTimeout:fn=>{resolve=fn;return 1;},clearTimeout(){},
 });
 return {...service,events,results,errors,tracks,calls,start(){return service.listenPhonetic(r=>results.push(r),e=>errors.push(e),()=>events.push('ready'),()=>events.push('processing'));},stopAutomatically(){resolve();}};
}
const flush=()=>new Promise(resolve=>setTimeout(resolve,20));
test('a real recording is sent without the expected letter and a sustained M transcript is returned',async()=>{
 const h=harness();h.start();await flush();assert.deepEqual(h.events,['ready']);h.stopAutomatically();await flush();
 assert.deepEqual(h.events,['ready','processing']);assert.equal(h.calls.length,1);assert.equal(h.calls[0].path,'/phonetic-recognition');assert.deepEqual(Object.keys(h.calls[0].body).sort(),['audioBase64','mimeType']);assert.equal(h.results[0].transcript,'Mmm.');assert.equal(h.tracks[0].stopped,true);
});
test('cancel stops the microphone without sending or saving an answer',async()=>{
 const h=harness();const control=h.start();await flush();control.cancel();await flush();assert.equal(h.tracks[0].stopped,true);assert.equal(h.calls.length,0);assert.equal(h.results.length,0);
});
test('permission denial reports an error instead of treating silence as an answer',async()=>{
 const h=harness({permissionError:true});h.start();await flush();assert.match(h.errors[0],/microphone permission/);assert.equal(h.results.length,0);
});
