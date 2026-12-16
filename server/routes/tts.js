const express=require('express');
const {requireAuth,requireRole}=require('../middleware/auth');
const {ttsLimiter}=require('../lib/rateLimiters');
const {createFilipinoSpeech}=require('../lib/filipinoSpeech');
const {logAudit}=require('../services/audit');
const MAX_TEXT_LENGTH=500;
const {syllabifyWord}=require('../lib/syllabify');
const publicAudioCache=new Map();

function createTtsRouter({authMiddleware=[requireAuth,requireRole('admin','teacher','parent','student')],limiter=ttsLimiter,cache, ...speechOptions}={}) {
 const router=express.Router(),speech=createFilipinoSpeech({...speechOptions,...(cache?{cache}:{}),maxEntries:cache===publicAudioCache?32:64});
 router.use(authMiddleware);router.use(limiter);
 router.post('/',async(req,res)=>{
  try {
   const {text,mode='auto',syllables}=req.body||{};
   if(typeof text!=='string'||!text.trim())return res.status(400).json({error:'Kailangan ang tekstong babasahin.'});
   if(text.length>MAX_TEXT_LENGTH)return res.status(400).json({error:`Masyadong mahaba ang teksto. Hanggang ${MAX_TEXT_LENGTH} karakter lamang.`});
   if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text))return res.status(400).json({error:'May hindi pinapayagang karakter sa teksto.'});
   if(syllables!==undefined){
    const normalized=value=>value.normalize('NFC').toLocaleLowerCase('fil-PH');
    const expected=syllabifyWord(text);
    if(mode!=='syllable'||!Array.isArray(syllables)||!syllables.length||syllables.length>12||syllables.length!==expected.length||syllables.some((part,index)=>typeof part!=='string'||normalized(part)!==normalized(expected[index])))return res.status(400).json({error:'Hindi tumutugma ang mga pantig sa salita.'});
   }
   const result=await speech.speak(text,{mode,syllables});
   if(req.user&&!result.cached)void logAudit({actor:{id:req.user.id,role:req.userRole},action:'SPEECH.TTS_SYNTHESIZE',target:{id:null},status:'successful',req}).catch(()=>{});
   return res.json(result);
  }catch(error){
   const status=[400,429,503].includes(error.status)?error.status:502;
   console.warn('[tts] Filipino synthesis unavailable',{status,requestId:req.requestId});
   return res.status(status).json({error:status===400?error.message:'Hindi mabigkas ang Filipino audio ngayon. Subukan muli.'});
  }
 });return router;
}
module.exports=createTtsRouter();
module.exports.createTtsRouter=createTtsRouter;
module.exports.MAX_TEXT_LENGTH=MAX_TEXT_LENGTH;
module.exports.publicAudioCache=publicAudioCache;
