const test=require('node:test'),assert=require('node:assert/strict');
const {createPhoneticRecognitionRouter}=require('../routes/phoneticRecognition');
async function withRouter(router,run){await run(router);}
const allow=(req,_res,next)=>{req.user={id:'test'};next();};
const noLimit=(_req,_res,next)=>next();
const send=(router,body)=>new Promise((resolve,reject)=>router.handle({method:'POST',url:'/',headers:{},body},{statusCode:200,status(code){this.statusCode=code;return this;},set(){return this;},json(value){resolve({status:this.statusCode,json:async()=>value});}},reject));
test('transcribes only actual audio with Filipino language and does not send the expected answer',async()=>{
 let call;const router=createPhoneticRecognitionRouter({authMiddleware:allow,limiter:noLimit,apiKey:'test',fetchImpl:async(_url,options)=>{call=options;return{ok:true,json:async()=>({text:'Mmm.',words:[{type:'word',text:'Mmm.'}]})};}});
 await withRouter(router,async url=>{const res=await send(url,{audioBase64:Buffer.alloc(300,7).toString('base64'),mimeType:'audio/webm'});assert.equal(res.status,200);assert.deepEqual(await res.json(),{transcript:'Mmm.'});});
 assert.equal(call.body.get('language_code'),'fil');assert.equal(call.body.get('model_id'),'scribe_v2');assert.equal(call.body.has('target'),false);
});
test('rejects invalid audio, silence and unauthorized attempts without manufacturing a transcript',async()=>{
 let calls=0;const router=createPhoneticRecognitionRouter({authMiddleware:allow,limiter:noLimit,apiKey:'test',fetchImpl:async()=>{calls++;return{ok:true,json:async()=>({text:'',words:[]})};}});
 await withRouter(router,async url=>{assert.equal((await send(url,{audioBase64:'bad',mimeType:'audio/webm'})).status,400);assert.equal(calls,0);assert.equal((await send(url,{audioBase64:Buffer.alloc(300,7).toString('base64'),mimeType:'audio/webm'})).status,422);});
 const deny=createPhoneticRecognitionRouter({authMiddleware:(_req,res)=>res.status(401).json({error:'Unauthorized'}),limiter:noLimit,apiKey:'test'});
 await withRouter(deny,async url=>assert.equal((await send(url,{audioBase64:Buffer.alloc(300,7).toString('base64'),mimeType:'audio/webm'})).status,401));
});
