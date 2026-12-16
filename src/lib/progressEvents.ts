import {validBaseReward,type AttemptReward,type BaseReward} from './progressReward';
import {api} from './api';
import {supabase} from './supabaseClient';
import type {AssessmentProgress} from './assessmentProgress';
type Input={contentId:string;transcript:string;source:'practice'|'assessment';assessmentAttemptId?:string;assessmentItemId?:string};
type Pending={eventId:string;body:{transcript:string;durationSeconds:number|null}};
type Response={baseReward:BaseReward;attemptReward?:AttemptReward;success:boolean;result:{attempt_id:string;accuracy:number;correct:boolean;guidance?:{word:string;syllables:string[];kind:string}[]};progress:{xp:number;total_attempts:number};xpAwarded:number;replayed:boolean;newlyPersistedAchievementIds:string[];recordedTranscript?:string};
const active=new Map<string,{answer:string;promise:Promise<Response>}>();

// Keep the exact pending request through reloads and ambiguous network failures.
export async function recordVerifiedAnswer(input:Input){
 const {data,error}=await supabase.auth.getSession();
 if(error||!data.session?.user.id)throw new Error('Mag-sign in muli upang ma-save ang sagot.');
 const key=`linawletra.progress.v1.${data.session.user.id}.${input.contentId}.${input.source}.${input.assessmentAttemptId||''}.${input.assessmentItemId||''}`;
 const existing=active.get(key);if(existing){
  if(existing.answer!==input.transcript)throw Object.assign(new Error('I-save muna ang nakabinbing sagot gamit ang subukan muli.'),{status:409,pendingTranscript:existing.answer});
  return existing.promise;
 }
 const promise=(async()=>{
  const saved=sessionStorage.getItem(key) || localStorage.getItem(key);
  let pending:Pending|null=saved?JSON.parse(saved):null;
  if(pending&&pending.body.transcript!==input.transcript){
   if(input.source!=='assessment')throw Object.assign(new Error('I-save muna ang nakabinbing sagot gamit ang subukan muli.'),{pendingTranscript:pending.body.transcript});
   const progress=await api<AssessmentProgress>(`/student/learn/assessment/${input.assessmentAttemptId}/progress`,{auth:true});
   if(progress.attempt_id!==input.assessmentAttemptId || !Array.isArray(progress.answers))throw new Error('Hindi makumpirma ang pagsusulit. Subukan muli.');
   const recorded=progress.answers.find(answer=>answer.event_id===pending!.eventId && answer.assessment_item_id===input.assessmentItemId && answer.content_id===input.contentId);
   if(recorded && (!recorded.content_attempt_id || typeof recorded.transcript!=='string'))throw new Error('Hindi makumpirma ang pagsusulit. Subukan muli.');
   // A queued draft from an older page may change until the server confirms it.
   // Confirmed receipts stay immutable; a concurrent save is reconciled below.
   pending={eventId:pending.eventId,body:recorded?{transcript:recorded.transcript,durationSeconds:recorded.durationSeconds??null}:{transcript:input.transcript,durationSeconds:null}};
   localStorage.setItem(key,JSON.stringify(pending));sessionStorage.setItem(key,JSON.stringify(pending));
  }
  if(!pending){
   const ticket=await api<{eventId:string;expiresAt:string}>('/student/progress/events/start',{auth:true,method:'POST',body:{contentId:input.contentId,source:input.source,...(input.source==='practice'?{newAttempt:true}:{}),...(input.source==='assessment'?{assessmentAttemptId:input.assessmentAttemptId,assessmentItemId:input.assessmentItemId}:{})}});
   if(!ticket.eventId||!Number.isFinite(Date.parse(ticket.expiresAt)))throw new Error('Hindi makumpirma ang pagsubok. Subukan muli.');
   pending={eventId:ticket.eventId,body:{transcript:input.transcript,durationSeconds:null}};
   localStorage.setItem(key,JSON.stringify(pending));
  }
  try{
   let result:Response;
   try {
    result=await api<Response>(`/student/progress/events/${pending.eventId}`,{auth:true,method:'POST',body:pending.body});
   } catch(caught) {
    if((caught as Error&{status?:number}).status!==409 || input.source!=='assessment')throw caught;
    // Another tab or a resumed assessment may have already saved this question.
    // Replay only its server-confirmed request; never replace the recorded answer.
    const progress=await api<AssessmentProgress>(`/student/learn/assessment/${input.assessmentAttemptId}/progress`,{auth:true});
    const recorded=progress.attempt_id===input.assessmentAttemptId && progress.answers?.find(answer=>
     answer.event_id===pending!.eventId && answer.assessment_item_id===input.assessmentItemId && answer.content_id===input.contentId);
    if(!recorded || !recorded.content_attempt_id || typeof recorded.transcript!=='string')throw caught;
    pending={eventId:recorded.event_id,body:{transcript:recorded.transcript,durationSeconds:recorded.durationSeconds??null}};
    result=await api<Response>(`/student/progress/events/${pending.eventId}`,{auth:true,method:'POST',body:pending.body});
   }
   if(result.success!==true||!Number.isSafeInteger(result.progress?.xp)||!Number.isSafeInteger(result.progress?.total_attempts)||!result.result?.attempt_id||typeof result.replayed!=='boolean'||!Array.isArray(result.newlyPersistedAchievementIds)||!validBaseReward(result.baseReward,input.contentId,result.xpAwarded,result.replayed,result.attemptReward?.xpAwarded))throw new Error('Hindi pa nakumpirma ang pag-save. I-save muli ang parehong sagot.');
   localStorage.removeItem(key);sessionStorage.removeItem(key);return {...result,recordedTranscript:pending.body.transcript};
  }catch(caught){if((caught as Error&{status?:number}).status===410){localStorage.removeItem(key);sessionStorage.removeItem(key);}throw caught;}
 })();
 active.set(key,{answer:input.transcript,promise});try{return await promise;}finally{active.delete(key);}
}
