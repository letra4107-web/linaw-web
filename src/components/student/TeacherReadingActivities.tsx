import {useEffect,useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {api} from '../../lib/api';
import {useAuth} from '../../lib/auth/AuthContext';
import {listenOnce,isSpeechRecognitionSupported,recognitionOptionsForText,type RecognitionHandle} from '../../lib/speech';
import {stopTtsPlayback} from '../../lib/ttsPlayer';
import {readingFeedbackForLevel} from '../../lib/feedbackMessages';
import {READING_LEVEL_OPTIONS,type ReadingActivity,type ReadingAttempt,type ActivityFeedback} from '../../lib/teacherReading';
import {TTSButton} from '../a11y/TTSButton';
import {SlowTTSButton} from '../a11y/SlowTTSButton';
import {PronunciationFeedback} from '../PronunciationFeedback';
import {SpeechAction} from './SpeechAction';
import {StressReadingText} from './StressReadingText';
import './teacher-reading.css';
interface ActivityData {activities:ReadingActivity[];attempts:ReadingAttempt[];}
interface Submission {attemptId:string;itemIndex:number;transcript:string;}
function ReadingPractice({activity,attempts,onBack,onSaved}:{activity:ReadingActivity;attempts:ReadingAttempt[];onBack:()=>void;onSaved:()=>void}) {
 const [index,setIndex]=useState(()=>{const unseen=activity.items.findIndex((_,i)=>!attempts.some(a=>a.item_index===i));return unseen<0?0:unseen;});
 const [state,setState]=useState<'ready'|'listening'|'processing'>('ready'),[error,setError]=useState(''),[pending,setPending]=useState<Submission|null>(null);
 const [result,setResult]=useState<{attempt:ReadingAttempt;feedback:ActivityFeedback;transcript:string}|null>(null);
 const handle=useRef<RecognitionHandle|null>(null),alive=useRef(true),saving=useRef(false);
 const item=activity.items[index];
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;handle.current?.cancel();stopTtsPlayback();};},[]);
 async function save(submission:Submission) {
  if(saving.current)return;saving.current=true;setState('processing');setError('');setPending(submission);
  try {
   const data=await api<{attempt:ReadingAttempt;feedback:ActivityFeedback}>('/reading-activities/student/'+activity.id+'/attempt',{method:'POST',auth:true,body:submission});
   if(alive.current){setResult({...data,transcript:submission.transcript});setPending(null);onSaved();}
  }catch(failure){if(alive.current)setError(failure instanceof Error?failure.message:'Hindi naitala ang sagot. Subukan muli.');}
  finally{saving.current=false;if(alive.current)setState('ready');}
 }
 function speak() {
  if(state==='processing'||pending)return;
  if(state==='listening'){handle.current?.();return;}
  if(!isSpeechRecognitionSupported()){setError('Gumamit ng browser na may pagkilala sa boses, gaya ng Chrome, at payagan ang mikropono.');return;}
  stopTtsPlayback();window.dispatchEvent(new Event('linaw-reading-start'));setResult(null);setError('');setState('listening');
  handle.current=listenOnce('fil-PH',({transcript})=>{if(alive.current)void save({attemptId:crypto.randomUUID(),itemIndex:index,transcript});},message=>{if(alive.current){setError(message);setState('ready');}},recognitionOptionsForText(item.text));
 }
 const done=new Set(attempts.map(a=>a.item_index)).size;
 return <section className="tra-panel tra-practice"><button type="button" className="tra-secondary" disabled={state!=='ready'||!!pending} onClick={onBack}>Bumalik sa mga gawain</button>
 <header><span className="tra-badge">{READING_LEVEL_OPTIONS.find(o=>o.value===activity.level)?.label}</span><h2>{activity.title}</h2><p>Babasahin {index+1} sa {activity.items.length} · {done} nasagutan</p></header>
 <div className="tra-target"><StressReadingText className="tra-reading-text" text={item.text}/>{item.meaning&&<p>{item.meaning}</p>}<p className="tra-help">Ang salungguhit ay gabay sa pantig na may diin.</p><div className="tra-actions"><TTSButton text={item.text} disabled={state!=='ready'}/><SlowTTSButton text={item.text} disabled={state!=='ready'}/></div></div>
 <SpeechAction state={state} onClick={speak} disabled={!!pending&&state==='ready'}/>
 {error&&<p role="alert" className="tra-error">{error}</p>}{pending&&state==='ready'&&<button type="button" className="tra-primary" onClick={()=>void save(pending)}>I-save muli ang sagot</button>}
 {result&&<><PronunciationFeedback attemptId={result.attempt.id} correct={result.feedback.correct} accuracy={result.feedback.accuracy} transcript={result.transcript} message={(result.feedback.correct?item.correctCompliment:item.incorrectCompliment)?.trim()||readingFeedbackForLevel(result.feedback.accuracy,activity.level,{correct:result.feedback.correct,difficulty:activity.level})} word={item.text} onRetry={()=>{setResult(null);speak();}}/>
 {!result.feedback.correct&&result.feedback.guides.length>0&&<section className="tra-result-guide"><h3>Balikan ang mga salitang ito</h3>{result.feedback.guides.map((guide,i)=><div key={i}><p>{guide.syllables.join(' · ')}</p><TTSButton text={guide.word}/></div>)}</section>}
 </>}
 <div className="tra-actions"><button className="tra-secondary" type="button" disabled={index===0||state!=='ready'||!!pending} onClick={()=>{setIndex(i=>i-1);setResult(null);setError('');}}>Nauna</button><button className="tra-primary" type="button" disabled={index===activity.items.length-1||state!=='ready'||!!pending} onClick={()=>{setIndex(i=>i+1);setResult(null);setError('');}}>Susunod</button></div>
 {done===activity.items.length&&<p role="status">Nasagutan mo na ang lahat ng babasahin. Naitala na ang mga resulta para sa iyong guro. Maaari kang magpraktis muli.</p>}
 </section>;
}
export function TeacherReadingActivities({delivery}:{delivery:'practice'|'homework'}) {
 const {user}=useAuth(),cache=useQueryClient();
 const [selected,setSelected]=useState<string|null>(null);
 const {data,isPending,error,refetch}=useQuery({queryKey:['student-reading-activities',user?.id],enabled:!!user,refetchInterval:30000,queryFn:()=>api<ActivityData>('/reading-activities/student',{auth:true})});
 const activity=data?.activities.find(a=>a.id===selected&&a.delivery===delivery);
 if(activity&&data)return <ReadingPractice key={activity.id} activity={activity} attempts={data.attempts.filter(a=>a.activity_id===activity.id)} onBack={()=>setSelected(null)} onSaved={()=>{void cache.invalidateQueries({queryKey:['student-reading-activities']});}}/>;
 const activities=data?.activities.filter(a=>a.delivery===delivery);
 return <section className="tra-practice" aria-label={delivery==='practice'?'Mga gawain sa pagbasa':'Takdang-aralin sa pagbasa'}><h2 className="text-xl font-bold">{delivery==='practice'?'Mga Gawain sa Pagbasa':'Takdang-Aralin sa Pagbasa'}</h2>
 {isPending&&<p role="status">Kinukuha ang mga gawain…</p>}{error&&<p role="alert">{error.message} <button type="button" onClick={()=>void refetch()}>Subukan muli</button></p>}
 {activities?.length===0&&<p>Wala pang {delivery==='practice'?'gawain':'takdang-aralin'} sa pagbasa mula sa iyong guro.</p>}
 <div className="tra-grid">{activities?.map(a=>{const done=new Set(data?.attempts.filter(attempt=>attempt.activity_id===a.id).map(attempt=>attempt.item_index)).size;return <article className="tra-card" key={a.id}><span className="tra-badge">{READING_LEVEL_OPTIONS.find(o=>o.value===a.level)?.label}</span><h3>{a.title}</h3><p>{a.section_name} · {a.items.length} babasahin</p>{a.due_at&&<p>Takdang araw: {new Date(a.due_at).toLocaleString('fil-PH',{timeZone:'Asia/Manila'})}</p>}<div className="tra-progress" role="progressbar" aria-label={'Progreso sa '+a.title} aria-valuemin={0} aria-valuemax={a.items.length} aria-valuenow={done}><span style={{width:100*done/a.items.length+'%'}}/></div><p>{done}/{a.items.length} nasagutan {done===a.items.length?'· Nakumpleto':''}</p><button className="tra-primary" type="button" onClick={()=>setSelected(a.id)}>{done===a.items.length?'Magsanay muli':done?'Ipagpatuloy':'Simulan'}</button></article>;})}</div>
 </section>;
}
