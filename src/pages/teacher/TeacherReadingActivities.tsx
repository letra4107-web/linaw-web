import {useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {api} from '../../lib/api';
import {useAuth} from '../../lib/auth/AuthContext';
import {TTSButton} from '../../components/a11y/TTSButton';
import {SlowTTSButton} from '../../components/a11y/SlowTTSButton';
import {SearchableSelect} from '../../components/forms/SearchableSelect';
import {DateTimePicker} from '../../components/forms/DateTimePicker';
import {CustomInput} from '../../components/forms/CustomInput';
import {StressReadingText} from '../../components/student/StressReadingText';
import {READING_LEVEL_OPTIONS,READING_TYPE_OPTIONS,type ReadingActivity,type ReadingActivityItem,type ReadingAttempt} from '../../lib/teacherReading';
import {showFormFeedback} from '../../lib/formFeedback';
import '../../components/student/teacher-reading.css';
interface Section {id:string;name:string;grade_level:number;}
interface Results {activity:ReadingActivity;students:{id:string;name:string;attempts:ReadingAttempt[]}[];}
function ReadingResults({id,onBack}:{id:string;onBack:()=>void}) {
 const {data,error,isPending,refetch}=useQuery({queryKey:['teacher-reading-results',id],queryFn:()=>api<Results>('/reading-activities/teacher/'+id+'/results',{auth:true})});
 return <section className="tra-panel"><button type="button" className="tra-secondary" onClick={onBack}>Bumalik sa mga gawain</button><h2>{data?.activity.title || 'Mga resulta'}</h2><button className="tra-secondary" type="button" onClick={()=>void refetch()}>I-refresh</button>
 {isPending&&<p role="status">Kinukuha ang mga resulta…</p>}{error&&<p role="alert">{error.message}</p>}
 <div className="tra-results">{data?.students.map(student=>{
  const latest=Array.from(new Map([...student.attempts].reverse().map(a=>[a.item_index,a])).values());
  const average=latest.length?Math.round(latest.reduce((sum,a)=>sum+a.accuracy,0)/latest.length):null;
  const completed=latest.length===data.activity.items.length;
  const completedAt=completed?latest.reduce((date,a)=>a.created_at>date?a.created_at:date,''):null;
  return <article className="tra-card" key={student.id}><h3>{student.name}</h3><p>{latest.length}/{data.activity.items.length} nasagutan · {average===null?'Wala pang sagot':average+'% sa pinakahuling mga sagot'}</p><p>{completed?'Nakumpleto':'Hindi pa kumpleto'}{completedAt&&data.activity.due_at&&completedAt>data.activity.due_at?' · Natapos matapos ang takdang araw':''}</p>
  {latest.map(a=><details key={a.id}><summary>{data.activity.items[a.item_index]?.text} · {a.accuracy}%</summary><p>Nakilalang sagot: {a.transcript}</p><p>{new Date(a.created_at).toLocaleString('fil-PH',{timeZone:'Asia/Manila'})}</p></details>)}</article>;
 })}</div>{data&&!data.students.length&&<p>Wala pang mag-aaral sa seksyong ito.</p>}
 </section>;
}
export function TeacherReadingActivities() {
 const {user}=useAuth(),cache=useQueryClient();
 const {data,error:loadError,isPending,refetch}=useQuery({queryKey:['teacher-reading-activities',user?.id],enabled:!!user,queryFn:()=>api<{sections:Section[];activities:ReadingActivity[]}>('/reading-activities/teacher',{auth:true})});
 const [id,setId]=useState<string>(()=>crypto.randomUUID()),[title,setTitle]=useState(''),[section,setSection]=useState(''),[level,setLevel]=useState('Beginner'),[type,setType]=useState('word'),[delivery,setDelivery]=useState('practice'),[due,setDue]=useState('');
 const [editing,setEditing]=useState<string|null>(null);
 const [items,setItems]=useState<ReadingActivityItem[]>([{text:'',meaning:''}]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[results,setResults]=useState<string|null>(null),[search,setSearch]=useState('');
 const inFlight=useRef(false),inputs=useRef<(HTMLInputElement|null)[]>([]);
 function change(index:number,part:Partial<ReadingActivityItem>){setItems(values=>values.map((item,i)=>i===index?{...item,...part}:item));}
 async function save(event:React.FormEvent) {
  event.preventDefault();if(inFlight.current)return;setError('');setNotice('');
  if(!section||!title.trim()||items.some(item=>!item.text.trim())){setError('Kumpletuhin ang pamagat, klase, at bawat babasahin.');return;}
  inFlight.current=true;setBusy(true);
  try {
   await api('/reading-activities/teacher',{method:'POST',auth:true,body:{id,title,sectionId:section,level,type,delivery,dueAt:delivery==='homework'&&due?new Date(due+':00+08:00').toISOString():null,items}});
   const wasEditing=Boolean(editing);setEditing(null);setId(crypto.randomUUID());setTitle('');setItems([{text:'',meaning:''}]);setDue('');
   setNotice(wasEditing?'Na-update na ang gawain. Maaari nang gamitin ng klase ang bagong bersyon.':'Naibigay na ang gawain. Maaari na itong pakinggan at bigkasin ng mga mag-aaral sa napiling klase.');
   showFormFeedback(wasEditing?'Na-update na ang gawain.':'Naibigay na ang gawain.');await cache.invalidateQueries({queryKey:['teacher-reading-activities']});await cache.invalidateQueries({queryKey:['student-reading-activities']});
  }catch(failure){setError(failure instanceof Error?failure.message:'Hindi mai-save ang gawain.');}
  finally{inFlight.current=false;setBusy(false);}
 }
 async function archive(activity:ReadingActivity){if(inFlight.current)return;inFlight.current=true;setBusy(true);setError('');try{await api('/reading-activities/teacher/'+activity.id+'/archive',{method:'POST',auth:true});await refetch();}catch(failure){setError((failure as Error).message);}finally{inFlight.current=false;setBusy(false);}}
 if(results)return <ReadingResults id={results} onBack={()=>setResults(null)}/>;
 return <div className="tra-workspace">
 <section className="tra-panel"><h2>{editing?'I-edit ang Gawain sa Pagbasa':'Gumawa ng Gawain sa Pagbasa'}</h2><p>{editing?'Ayusin ang mga salita, parirala, o pangungusap at i-save ang pagbabago.':'Magdagdag ng tekstong Tagalog na mapapakinggan, mababasa, at mabibigkas ng iyong klase.'}</p>
 {isPending&&<p role="status">Kinukuha ang iyong mga klase…</p>}{loadError&&<p role="alert">{loadError.message} <button type="button" onClick={()=>void refetch()}>Subukan muli</button></p>}
 {data&&!data.sections.length&&<p role="status">Wala ka pang nakatalagang seksyon. Magpatulong sa administrator upang magtalaga ng klase.</p>}
 <form onSubmit={event=>void save(event)}><fieldset disabled={busy||!data?.sections.length} className="tra-fields">
 <CustomInput label="Pamagat" required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Hal. Magkaibang diin ng salita"/>
 <label>Klase<SearchableSelect label="Klase" value={section} onChange={setSection} required options={(data?.sections||[]).map(s=>({value:s.id,label:'Baitang '+s.grade_level+' · '+s.name}))}/></label>
 <div className="tra-form-row"><label>Antas<SearchableSelect label="Antas" value={level} onChange={setLevel} options={READING_LEVEL_OPTIONS}/></label><label>Uri<SearchableSelect label="Uri ng babasahin" value={type} onChange={setType} options={READING_TYPE_OPTIONS}/></label></div>
 <label>Paraan ng pagbibigay<SearchableSelect label="Paraan ng pagbibigay" value={delivery} onChange={setDelivery} options={[{value:'practice',label:'Pagsasanay — Mga Gawain'},{value:'homework',label:'Takdang-Aralin'}]}/></label>
 {delivery==='homework'&&<label>Takdang araw (opsyonal)<DateTimePicker label="Takdang araw" value={due} onChange={setDue}/></label>}
 <p className="tra-help">Lagyan ng tuldik ang mga salitang kailangan ng malinaw na diin, halimbawa: búkas (susunod na araw) at bukás (hindi nakasara). Pakinggan muna ang halimbawa bago ibigay sa klase.</p>
 <div className="tra-items-table-wrap"><table className="tra-items-table"><caption className="sr-only">Mga babasahin na idaragdag sa gawain</caption><thead><tr><th scope="col">#</th><th scope="col">Babasahin</th><th scope="col">Kahulugan o konteksto</th><th scope="col">Pakikinig</th><th scope="col"><span className="sr-only">Aksyon</span></th></tr></thead><tbody>{items.map((item,index)=><tr key={index}><th scope="row">{index+1}</th><td><label className="tra-table-field" htmlFor={'reading-item-'+index}><span className="sr-only">Babasahin {index+1}</span><input ref={element=>{inputs.current[index]=element;}} id={'reading-item-'+index} required maxLength={500} value={item.text} onChange={e=>change(index,{text:e.target.value})} placeholder={type==='word'?'Hal. bÃºkas':type==='phrase'?'Hal. sa aming bahay':'Hal. BukÃ¡s ang pinto.'}/></label><div className="tra-accents" aria-label={'Maglagay ng tuldik sa babasahin '+(index+1)}>{['Ã¡','Ã©','Ã­','Ã³','Ãº','Ã ','Ã¨','Ã¬','Ã²','Ã¹','Ã¢','Ãª','Ã®','Ã´','Ã»'].map(accent=><button key={accent} type="button" aria-label={'Ipasok ang '+accent} onPointerDown={event=>event.preventDefault()} onClick={()=>{const input=inputs.current[index],start=input?.selectionStart??item.text.length,end=input?.selectionEnd??start;change(index,{text:item.text.slice(0,start)+accent+item.text.slice(end)});requestAnimationFrame(()=>{input?.focus();input?.setSelectionRange(start+1,start+1);});}}>{accent}</button>)}</div></td><td><CustomInput label={'Kahulugan o konteksto para sa babasahin '+(index+1)} maxLength={300} value={item.meaning} onChange={e=>change(index,{meaning:e.target.value})}/></td><td>{item.text.trim()&&<div className="tra-table-audio"><StressReadingText className="tra-reading-text" text={item.text}/><TTSButton text={item.text} rate={1} label="Pakinggan · 1x"/><SlowTTSButton text={item.text}/></div>}</td><td>{items.length>1&&<button className="tra-secondary" type="button" aria-label={'Alisin ang babasahin '+(index+1)} onClick={()=>setItems(values=>values.filter((_,i)=>i!==index))}>Alisin</button>}</td></tr>)}</tbody></table></div> <button type="button" className="tra-secondary" disabled={items.length>=30} onClick={()=>setItems(values=>[...values,{text:'',meaning:''}])}>+ Magdagdag ng babasahin ({items.length}/30)</button>
 <button type="submit" className="tra-primary">{busy?(editing?'Sine-save…':'Ibinibigay…'):(editing?'I-save ang Pagbabago':'Ibigay sa klase')}</button>
 </fieldset></form>{error&&<p role="alert" className="tra-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 </section>
 <section className="tra-panel"><h2>Mga Gawaing Ibinigay</h2><CustomInput label="Hanapin ang gawain" type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Pamagat o klase"/>
 <div className="tra-library">{data?.activities.filter(a=>(a.title+' '+data.sections.find(s=>s.id===a.section_id)?.name).toLowerCase().includes(search.toLowerCase())).map(activity=><article className="tra-card" key={activity.id}><span className="tra-badge">{activity.delivery==='homework'?'Takdang-Aralin':'Pagsasanay'}</span><h3>{activity.title}</h3><p>{data.sections.find(s=>s.id===activity.section_id)?.name} · {READING_LEVEL_OPTIONS.find(o=>o.value===activity.level)?.label} · {activity.items.length} babasahin</p>{activity.due_at&&<p>Takdang araw: {new Date(activity.due_at).toLocaleString('fil-PH',{timeZone:'Asia/Manila'})}</p>}<div className="tra-actions"><button className="tra-primary" type="button" disabled={busy} onClick={()=>setResults(activity.id)}>Mga resulta</button><button className="tra-secondary" type="button" disabled={busy} onClick={()=>{setEditing(activity.id);setId(activity.id);setTitle(activity.title);setSection(activity.section_id);setLevel(activity.level);setType(activity.activity_type);setDelivery(activity.delivery);setDue(activity.due_at?new Date(activity.due_at).toISOString().slice(0,16):'');setItems(activity.items);window.scrollTo({top:0,behavior:'smooth'});}}>I-edit</button><button className="tra-secondary" type="button" disabled={busy} onClick={()=>void archive(activity)}>Itago ang gawain</button></div></article>)}</div>
 {data&&!data.activities.length&&<p>Wala ka pang ibinibigay na gawain sa pagbasa.</p>}
 </section></div>;
}
