const test=require('node:test');
const assert=require('node:assert/strict');
const {createTtsRouter}=require('../routes/tts');

test('syllable route validates the displayed word and returns aligned audio',async()=>{
 let calls=0;
 const router=createTtsRouter({authMiddleware:(_req,_res,next)=>next(),limiter:(_req,_res,next)=>next(),reviewedRegistry:{entries:{}},apiKey:'test',voiceId:'test',fetchImpl:async(_url,options)=>{calls++;const {text}=JSON.parse(options.body);return {ok:true,json:async()=>({audio_base64:'bXAz',alignment:{characters:[...text],character_start_times_seconds:[...text].map((_,i)=>i*.02)}})};}});
 const request=body=>new Promise((resolve,reject)=>{let status=200;router.handle({method:'POST',url:'/',body,headers:{}},{status(code){status=code;return this;},json(data){resolve({status,data});}},reject);});
 const good=await request({text:'bata',mode:'syllable',syllables:['ba','ta']});
 assert.equal(good.status,200);assert.equal(good.data.timepoints.length,2);assert.ok(good.data.timepoints[1].timeSeconds>0);
 const bad=await request({text:'bata',mode:'syllable',syllables:['ba','hay']});assert.equal(bad.status,400);assert.equal(calls,1);
});
