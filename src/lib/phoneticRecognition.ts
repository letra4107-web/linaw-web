import {api} from './api';
import type {RecognitionHandle,RecognitionResult} from './speech';

/** Record the actual short phonetic sound, without sending the expected answer. */
export function canRecordPhonetic(): boolean {
 return typeof MediaRecorder!=='undefined' && typeof navigator!=='undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
}
export function listenPhonetic(onResult:(result:RecognitionResult)=>void,onError:(message:string)=>void,onReady:()=>void,onProcessing:()=>void):RecognitionHandle {
 let stream:MediaStream|null=null,recorder:MediaRecorder|null=null,timer:ReturnType<typeof setTimeout>|undefined,canceled=false,settled=false,stopping=false;
 const chunks:Blob[]=[];
 const release=()=>{clearTimeout(timer);stream?.getTracks().forEach(track=>track.stop());stream=null;};
 const fail=(message:string)=>{if(canceled||settled)return;settled=true;release();onError(message);};
 const stop=()=>{
  if(canceled||settled||stopping)return;
  if(!recorder||recorder.state==='inactive'){fail('Hindi pa handa ang mikropono. Subukan muli.');return;}
  stopping=true;clearTimeout(timer);onProcessing();recorder.stop();
 };
 const cancel=()=>{if(canceled||settled)return;canceled=true;clearTimeout(timer);if(recorder&&recorder.state!=='inactive')try{recorder.stop();}catch{/* already stopped */}release();};
 void (async()=>{
  try{
   stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:false,autoGainControl:true}});
   if(canceled){release();return;}
   const preferred=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported(type));
   recorder=preferred?new MediaRecorder(stream,{mimeType:preferred,audioBitsPerSecond:64000}):new MediaRecorder(stream,{audioBitsPerSecond:64000});
   const mimeType=recorder.mimeType.split(';')[0].toLowerCase();
   if(!['audio/webm','audio/mp4','audio/ogg','audio/wav','audio/mpeg'].includes(mimeType)){fail('Hindi suportado ng browser ang recording na ito. Subukan sa Chrome.');return;}
   recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
   recorder.onerror=()=>fail('Hindi na-record ang tunog. Subukan muli.');
   recorder.onstop=()=>{void (async()=>{
    release();if(canceled||settled)return;
    try{
     const bytes=new Uint8Array(await new Blob(chunks,{type:mimeType}).arrayBuffer());
     if(bytes.length<256||bytes.length>512*1024)throw new Error('Hindi sapat ang recording. Subukan muli.');
     let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
     const result=await api<{transcript:string}>('/phonetic-recognition',{method:'POST',auth:true,body:{audioBase64:btoa(binary),mimeType}});
     if(canceled||settled)return;
     const transcript=result.transcript?.trim();if(!transcript)throw new Error('Hindi pa nakilala ang tunog. Subukang bigkasin ito nang medyo mas mahaba.');
     settled=true;onResult({transcript,confidence:0});
    }catch(error){fail(error instanceof Error?error.message:'Hindi maproseso ang pagbigkas. Subukan muli.');}
   })();};
   recorder.start();onReady();timer=setTimeout(stop,4500);
  }catch(error){
   const name=typeof error==='object'&&error!==null&&'name' in error?String(error.name):'';
   fail(name==='NotAllowedError'?'Kailangan ng microphone permission. Payagan ito sa browser at subukan muli.':'Hindi masimulan ang mikropono. Subukan muli.');
  }
 })();
 return Object.assign(stop,{cancel});
}
