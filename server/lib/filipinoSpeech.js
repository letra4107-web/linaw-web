const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {REVISION,prepareFilipinoPronunciation}=require('./filipinoPronunciation');
const dictionary=require('../assets/pronunciation/filipino-dictionary.json');
const phonics=require('../assets/pronunciation/phonics/manifest.json');
const reviewed=require('../assets/pronunciation/reviewed/manifest.json');
const MODEL_ID='eleven_v4';
const MAX_AUDIO_BYTES=8*1024*1024;
const failure=(status,message)=>Object.assign(new Error(message),{status});

function createFilipinoSpeech({apiKey=process.env.ELEVENLABS_API_KEY,voiceId=process.env.ELEVENLABS_VOICE_ID,fetchImpl=global.fetch,dictionaryId=process.env.ELEVENLABS_FILIPINO_DICTIONARY_ID||dictionary.dictionaryId,dictionaryVersionId=process.env.ELEVENLABS_FILIPINO_DICTIONARY_VERSION_ID||dictionary.versionId,cache=new Map(),maxEntries=64,now=Date.now,phonicsRegistry=phonics,reviewedRegistry=reviewed}={}) {
 const pending=new Map();
 const cacheLimit=Math.max(1,Math.min(256,Number(maxEntries)||64));
 function phonicsEntry(prepared) {
  if(prepared.inputType==='letter'&&prepared.mode!=='letter_name')return phonicsRegistry.entries[prepared.originalText.toLocaleLowerCase('fil-PH')];
  if(prepared.units?.length===1&&prepared.units[0].inputType==='letter')return phonicsRegistry.entries[prepared.originalText.toLocaleLowerCase('fil-PH')];
 }
 function reviewedEntry(prepared) {
  const singleSyllable=prepared.units?.length===1&&prepared.units[0].inputType==='syllable';
  if(prepared.mode==='letter_name'||prepared.inputType==='letter'||(prepared.units&&!singleSyllable))return undefined;
  return reviewedRegistry.entries[prepared.originalText.toLocaleLowerCase('fil-PH')];
 }
 function keyFor(prepared) {
  const kind=prepared.units?'syllables':prepared.mode==='letter_name'?'letter_name':prepared.inputType==='letter'?'letter_sound':'reading';
  const entry=phonicsEntry(prepared);
  const exact=reviewedEntry(prepared);
  return crypto.createHash('sha256').update(JSON.stringify([REVISION,voiceId,MODEL_ID,dictionaryId,dictionaryVersionId,kind,prepared.text,'mp3_44100_128',entry?.sha256,entry?.reviewStatus,exact?.sha256])).digest('hex');
 }
 function prepare(text,options={}) {return prepareFilipinoPronunciation(text,options);}
 async function generate(prepared) {
  if((prepared.inputType==='letter'&&prepared.mode!=='letter_name')||(prepared.units?.length===1&&prepared.units[0].inputType==='letter')) {
   const entry=phonicsEntry(prepared);
   if(!entry||entry.reviewStatus!=='approved')throw failure(503,'Hindi pa handa ang malinaw na tunog ng letrang ito. Subukan muli mamaya.');
   if(!/^[a-z]+\.mp3$/.test(entry.file))throw failure(503,'Hindi pa handa ang Filipino audio.');
   const bytes=fs.readFileSync(path.join(__dirname,'../assets/pronunciation/phonics',entry.file));
   if(crypto.createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw failure(503,'Hindi mabasa ang Filipino audio.');
   return {audioContent:bytes.toString('base64'),speakingRate:entry.speakingRate,languageCode:'fil-PH',pronunciationVersion:REVISION,inputType:prepared.inputType,...(prepared.units?{timepoints:[{markName:'s0',timeSeconds:0}]}:{})};
  }
  const exact=reviewedEntry(prepared);
  if(exact?.reviewStatus==='approved'){
   if(!/^reading-\d+\.mp3$/.test(exact.file))throw failure(503,'Hindi pa handa ang Filipino audio.');
   const bytes=fs.readFileSync(path.join(__dirname,'../assets/pronunciation/reviewed',exact.file));
   if(crypto.createHash('sha256').update(bytes).digest('hex')!==exact.sha256)throw failure(503,'Hindi mabasa ang Filipino audio.');
   return {audioContent:bytes.toString('base64'),speakingRate:exact.speakingRate,languageCode:'fil-PH',pronunciationVersion:REVISION,inputType:prepared.inputType,...(prepared.units?{timepoints:[{markName:'s0',timeSeconds:0}]}:{})};
  }
  if (!prepared.units && prepared.originalText.toLocaleLowerCase('fil-PH')==='ilog' && prepared.mode!=='letter_name') {
   return {audioContent:fs.readFileSync(path.join(__dirname,'../assets/pronunciation/ilog.mp3')).toString('base64'),speakingRate:.7,languageCode:'fil-PH',pronunciationVersion:REVISION,inputType:'word'};
  }
  if(!apiKey?.trim()||!voiceId?.trim()||!dictionaryId||!dictionaryVersionId)throw failure(503,'Hindi pa handa ang Filipino audio. Subukan muli mamaya.');
  // Non-English IPA is supported by v4. v2/v3 must not silently ignore these
  // rules or reinterpret phonetic consonants as English letter names.
  const response=await fetchImpl(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId.trim())}/with-timestamps?output_format=mp3_44100_128`,{
   method:'POST',headers:{'Content-Type':'application/json','xi-api-key':apiKey.trim()},signal:AbortSignal.timeout(45000),
   body:JSON.stringify({text:prepared.text,model_id:MODEL_ID,language_code:'fil',apply_text_normalization:'off',seed:783921,voice_settings:{stability:.75,similarity_boost:.85},pronunciation_dictionary_locators:[{pronunciation_dictionary_id:dictionaryId,version_id:dictionaryVersionId}]}),
  });
  const body=await response.json().catch(()=>({}));
  if(!response.ok||typeof body.audio_base64!=='string'||!body.audio_base64.length)throw failure(response.status===429?429:502,'Hindi mabigkas ang Filipino audio ngayon. Subukan muli.');
  const bytes=Buffer.from(body.audio_base64,'base64');
  if(!bytes.length||bytes.length>MAX_AUDIO_BYTES)throw failure(502,'Hindi mabasa ang nabuong Filipino audio. Subukan muli.');
  const result={audioContent:body.audio_base64,speakingRate:1,languageCode:'fil-PH',pronunciationVersion:REVISION,inputType:prepared.inputType};
  if(prepared.units) {
   const alignments=[body.alignment,body.normalized_alignment].filter(Boolean);
   const aligned=alignments.find(a=>Array.isArray(a.characters)&&a.characters.join('')===prepared.text)||alignments.find(a=>!a.characters&&Array.isArray(a.character_start_times_seconds)&&a.character_start_times_seconds.length>=prepared.text.length);
   if(!aligned)throw failure(502,'Hindi maitugma ang audio sa mga pantig. Subukan muli.');
   const starts=aligned.character_start_times_seconds;
   const points=prepared.segmentOffsets.map((offset,i)=>({markName:`s${i}`,timeSeconds:Number(starts[offset])}));
   if(points.some((p,i)=>!Number.isFinite(p.timeSeconds)||p.timeSeconds<0||(i>0&&p.timeSeconds<=points[i-1].timeSeconds)))throw failure(502,'Hindi maitugma ang audio sa mga pantig. Subukan muli.');
   result.timepoints=points;
  }
  return result;
 }
 async function speakPrepared(prepared) {
  const key=keyFor(prepared),entry=cache.get(key);
  if(entry&&entry.expiresAt>now())return {...entry.result,cached:true};
  if(entry)cache.delete(key);
  if(pending.has(key))return {...await pending.get(key),cached:true};
  const task=generate(prepared).then(result=>{
   while(cache.size>=cacheLimit)cache.delete(cache.keys().next().value);
   cache.set(key,{result,expiresAt:now()+3600000});return {...result,cached:false};
  });pending.set(key,task);
  try{return await task;}finally{pending.delete(key);}
 }
 return {prepare,keyFor,speakPrepared,speak:(text,options)=>speakPrepared(prepare(text,options)),modelId:MODEL_ID,revision:REVISION};
}
module.exports={createFilipinoSpeech,MODEL_ID};
