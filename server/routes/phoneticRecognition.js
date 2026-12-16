const express = require('express');
const {requireAuth, requireRole} = require('../middleware/auth');
const {userLimiter} = require('../lib/rateLimiters');
const allowed = {'audio/webm':'webm','audio/mp4':'m4a','audio/ogg':'ogg','audio/wav':'wav','audio/mpeg':'mp3'};
const limit = 512 * 1024;

function createPhoneticRecognitionRouter({authMiddleware=[requireAuth,requireRole('student')],limiter=userLimiter({windowMs:60_000,limit:20}),fetchImpl=global.fetch,apiKey=process.env.ELEVENLABS_API_KEY}={}) {
 const router=express.Router();router.use(authMiddleware);router.use(limiter);
 router.post('/',async(req,res)=>{
  const {audioBase64}=req.body||{},mime=String(req.body?.mimeType||'').split(';')[0].trim().toLowerCase();
  if(typeof audioBase64!=='string'||!allowed[mime]||audioBase64.length>Math.ceil(limit/3)*4||audioBase64.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64))return res.status(400).json({error:'Hindi mabasa ang recording. Subukan muli.'});
  const bytes=Buffer.from(audioBase64,'base64');
  if(bytes.length<256||bytes.length>limit||bytes.toString('base64')!==audioBase64)return res.status(400).json({error:'Hindi mabasa ang recording. Subukan muli.'});
  if(!apiKey?.trim())return res.status(503).json({error:'Hindi pa handa ang pagkilala sa boses. Subukan muli mamaya.'});
  try{
   const form=new FormData();form.append('file',new Blob([bytes],{type:mime}),`reading.${allowed[mime]}`);form.append('model_id','scribe_v2');form.append('language_code','fil');form.append('tag_audio_events','false');form.append('diarize','false');
   // The answer is never sent to the recognizer; only actual microphone audio.
   const response=await fetchImpl('https://api.elevenlabs.io/v1/speech-to-text',{method:'POST',headers:{'xi-api-key':apiKey.trim()},body:form,signal:AbortSignal.timeout(25000)});
   const body=await response.json().catch(()=>({}));
   if(!response.ok)return res.status(response.status===429?429:503).json({error:'Hindi maproseso ang pagbigkas ngayon. Subukan muli.'});
   const transcript=typeof body.text==='string'?body.text.trim():'';
   if(!transcript||!Array.isArray(body.words)||!body.words.some(word=>word.type==='word'&&word.text?.trim()))return res.status(422).json({error:'Hindi pa nakilala ang tunog. Subukang bigkasin ito nang medyo mas mahaba.'});
   return res.json({transcript});
  }catch{return res.status(503).json({error:'Hindi makakonekta sa pagkilala ng boses. Subukan muli.'});}
 });return router;
}
module.exports=createPhoneticRecognitionRouter();module.exports.createPhoneticRecognitionRouter=createPhoneticRecognitionRouter;
