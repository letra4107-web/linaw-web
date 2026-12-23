import {useRef,useState} from 'react';
import {BookOpen,ChevronLeft,ChevronRight,ClipboardList,Search,Sparkles} from 'lucide-react';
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
const PAGE_SIZE=8;
function TablePager({page,pages,total,size=PAGE_SIZE,onChange,label}:{page:number;pages:number;total:number;size?:number;onChange:(page:number)=>void;label:string}) {
 if(total<=size)return null;
 return <nav className="tra-pagination" aria-label={label}><span>Ipinapakita ang {(page-1)*size+1}–{Math.min(page*size,total)} sa {total}</span><div><button type="button" disabled={page<=1} onClick={()=>onChange(page-1)} aria-label="Nakaraang pahina"><ChevronLeft aria-hidden size={17}/></button><span>Pahina {page} sa {pages}</span><button type="button" disabled={page>=pages} onClick={()=>onChange(page+1)} aria-label="Susunod na pahina"><ChevronRight aria-hidden size={17}/></button></div></nav>;
}
function ReadingResults({id,onBack}:{id:string;onBack:()=>void}) {
 const {data,error,isPending,refetch}=useQuery({queryKey:['teacher-reading-results',id],queryFn:()=>api<Results>('/reading-activities/teacher/'+id+'/results',{auth:true})});
 const [page,setPage]=useState(1),students=data?.students??[],pages=Math.max(1,Math.ceil(students.length/PAGE_SIZE));
 return <section className="tra-panel"><button type="button" className="tra-secondary" onClick={onBack}>Bumalik sa mga gawain</button><h2>{data?.activity.title || 'Mga resulta'}</h2><button className="tra-secondary" type="button" onClick={()=>void refetch()}>I-refresh</button>
 {isPending&&<p role="status">Kinukuha ang mga resulta…</p>}{error&&<p role="alert">{error.message}</p>}
 <div className="tra-results">{students.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE).map(student=>{
  const activity=data!.activity;
  const latest=Array.from(new Map([...student.attempts].reverse().map(a=>[a.item_index,a])).values());
  const average=latest.length?Math.round(latest.reduce((sum,a)=>sum+a.accuracy,0)/latest.length):null;
  const completed=latest.length===activity.items.length;
  const completedAt=completed?latest.reduce((date,a)=>a.created_at>date?a.created_at:date,''):null;
  return <article className="tra-card" key={student.id}><h3>{student.name}</h3><p>{latest.length}/{activity.items.length} nasagutan · {average===null?'Wala pang sagot':average+'% sa pinakahuling mga sagot'}</p><p>{completed?'Nakumpleto':'Hindi pa kumpleto'}{completedAt&&activity.due_at&&completedAt>activity.due_at?' · Natapos matapos ang takdang araw':''}</p>
  {latest.map(a=><details key={a.id}><summary>{activity.items[a.item_index]?.text} · {a.accuracy}%</summary><p>Nakilalang sagot: {a.transcript}</p><p>{new Date(a.created_at).toLocaleString('fil-PH',{timeZone:'Asia/Manila'})}</p></details>)}</article>;
 })}</div>{data&&!data.students.length&&<p>Wala pang mag-aaral sa seksyong ito.</p>}<TablePager page={page} pages={pages} total={students.length} onChange={setPage} label="Mga pahina ng resulta"/>
 </section>;
}
export function TeacherReadingActivities() {
 const {user}=useAuth(),cache=useQueryClient();
 const {data,error:loadError,isPending,refetch}=useQuery({queryKey:['teacher-reading-activities',user?.id],enabled:!!user,queryFn:()=>api<{sections:Section[];activities:ReadingActivity[]}>('/reading-activities/teacher',{auth:true})});
 const [id,setId]=useState<string>(()=>crypto.randomUUID()),[title,setTitle]=useState(''),[section,setSection]=useState(''),[level,setLevel]=useState('Beginner'),[type,setType]=useState('word'),[delivery,setDelivery]=useState('practice'),[due,setDue]=useState('');
 const [editing,setEditing]=useState<string|null>(null);
 const [items,setItems]=useState<ReadingActivityItem[]>([{text:'',meaning:''}]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[results,setResults]=useState<string|null>(null),[search,setSearch]=useState('');
 const [itemPage,setItemPage]=useState(1),[activityPage,setActivityPage]=useState(1);
 const filteredActivities=(data?.activities??[]).filter(a=>(a.title+' '+(data?.sections.find(s=>s.id===a.section_id)?.name??'')).toLowerCase().includes(search.toLowerCase()));
 const activityPages=Math.max(1,Math.ceil(filteredActivities.length/PAGE_SIZE)),visibleActivityPage=Math.min(activityPage,activityPages);
 const inFlight=useRef(false),inputs=useRef<(HTMLInputElement|null)[]>([]);
 function change(index:number,part:Partial<ReadingActivityItem>){setItems(values=>values.map((item,i)=>i===index?{...item,...part}:item));}
 async function save(event:React.FormEvent) {
  event.preventDefault();if(inFlight.current)return;setError('');setNotice('');
  if(!section||!title.trim()||items.some(item=>!item.text.trim())){setError('Kumpletuhin ang pamagat, klase, at bawat babasahin.');return;}
  inFlight.current=true;setBusy(true);
  try {
   await api('/reading-activities/teacher',{method:'POST',auth:true,body:{id,title,sectionId:section,level,type,delivery,dueAt:delivery==='homework'&&due?new Date(due+':00+08:00').toISOString():null,items}});
   const wasEditing=Boolean(editing);setEditing(null);setId(crypto.randomUUID());setTitle('');setItems([{text:'',meaning:''}]);setItemPage(1);setDue('');
   setNotice(wasEditing?'Na-update na ang gawain. Maaari nang gamitin ng klase ang bagong bersyon.':'Naibigay na ang gawain. Maaari na itong pakinggan at bigkasin ng mga mag-aaral sa napiling klase.');
   showFormFeedback(wasEditing?'Na-update na ang gawain.':'Naibigay na ang gawain.');await cache.invalidateQueries({queryKey:['teacher-reading-activities']});await cache.invalidateQueries({queryKey:['student-reading-activities']});
  }catch(failure){setError(failure instanceof Error?failure.message:'Hindi mai-save ang gawain.');}
  finally{inFlight.current=false;setBusy(false);}
 }
 async function archive(activity:ReadingActivity){if(inFlight.current)return;inFlight.current=true;setBusy(true);setError('');try{await api('/reading-activities/teacher/'+activity.id+'/archive',{method:'POST',auth:true});await refetch();}catch(failure){setError((failure as Error).message);}finally{inFlight.current=false;setBusy(false);}}
 if(results)return <ReadingResults id={results} onBack={()=>setResults(null)}/>;
 return <div className="tra-page">
 <header className="tra-intro"><div className="tra-intro-icon"><BookOpen aria-hidden size={28}/></div><div className="tra-intro-copy"><span className="tra-eyebrow"><Sparkles aria-hidden size={15}/> Reading studio</span><h1>Mga Gawain sa Pagbasa</h1><p>Bumuo ng makabuluhang pagsasanay, magbigay ng personal na feedback, at subaybayan ang pag-unlad ng klase.</p></div><div className="tra-intro-steps" aria-label="Mga hakbang"><span><b>01</b> Ihanda</span><span><b>02</b> Magdagdag</span><span><b>03</b> Ibigay</span></div></header>
 <div className="tra-workspace"><section className="tra-panel tra-create-panel"><div className="tra-section-heading"><div className="tra-heading-icon"><BookOpen aria-hidden size={19}/></div><div><span className="tra-kicker">Bumuo ng aktibidad</span><h2>{editing?'I-edit ang Gawain sa Pagbasa':'Gumawa ng Gawain sa Pagbasa'}</h2><p>{editing?'Ayusin ang mga salita, parirala, o pangungusap at i-save ang pagbabago.':'Ihanda ang babasahin at ang feedback na maririnig ng bawat mag-aaral.'}</p></div></div>
 {isPending&&<p role="status">Kinukuha ang iyong mga klase…</p>}{loadError&&<p role="alert">{loadError.message} <button type="button" onClick={()=>void refetch()}>Subukan muli</button></p>}
 {data&&!data.sections.length&&<p role="status">Wala ka pang nakatalagang seksyon. Magpatulong sa administrator upang magtalaga ng klase.</p>}
 <form onSubmit={event=>void save(event)}><fieldset disabled={busy||!data?.sections.length} className="tra-fields">
 <CustomInput label="Pamagat" required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Hal. Magkaibang diin ng salita"/>
 <label>Klase<SearchableSelect label="Klase" value={section} onChange={setSection} required options={(data?.sections||[]).map(s=>({value:s.id,label:'Baitang '+s.grade_level+' · '+s.name}))}/></label>
 <div className="tra-form-row"><label>Antas<SearchableSelect label="Antas" value={level} onChange={setLevel} options={READING_LEVEL_OPTIONS}/></label><label>Uri<SearchableSelect label="Uri ng babasahin" value={type} onChange={setType} options={READING_TYPE_OPTIONS}/></label></div>
 <label>Paraan ng pagbibigay<SearchableSelect label="Paraan ng pagbibigay" value={delivery} onChange={setDelivery} options={[{value:'practice',label:'Pagsasanay — Mga Gawain'},{value:'homework',label:'Takdang-Aralin'}]}/></label>
 {delivery==='homework'&&<label>Takdang araw (opsyonal)<DateTimePicker label="Takdang araw" value={due} onChange={setDue}/></label>}
 <p className="tra-help">Lagyan ng tuldik ang mga salitang kailangan ng malinaw na diin, halimbawa: búkas (susunod na araw) at bukás (hindi nakasara). Pakinggan muna ang halimbawa bago ibigay sa klase. Iayon ang dalawang feedback na opsyonal sa antas na pinili; kung may mensahe, iyon mismo ang maririnig ng mag-aaral.</p>
 <div className="tra-items-table-wrap"><table className="tra-items-table"><caption className="sr-only">Mga babasahin at feedback na idaragdag sa gawain</caption><thead><tr><th scope="col">#</th><th scope="col">Babasahin</th><th scope="col">Paglalarawan</th><th scope="col">Feedback kapag tama</th><th scope="col">Feedback kapag mali</th><th scope="col">Pakikinig</th><th scope="col"><span className="sr-only">Aksyon</span></th></tr></thead><tbody>{items.slice((itemPage-1)*PAGE_SIZE,itemPage*PAGE_SIZE).map(item=>{const index=items.indexOf(item);return <tr key={index}><th scope="row">{index+1}</th><td><label className="tra-table-field" htmlFor={'reading-item-'+index}><span className="sr-only">Babasahin {index+1}</span><input ref={element=>{inputs.current[index]=element;}} id={'reading-item-'+index} required maxLength={500} value={item.text} onChange={e=>change(index,{text:e.target.value})} placeholder={type==='word'?'Hal. búkas':type==='phrase'?'Hal. sa aming bahay':'Hal. Bukás ang pinto.'}/></label><div className="tra-accents" aria-label={'Maglagay ng tuldik sa babasahin '+(index+1)}>{['á','é','í','ó','ú','à','è','ì','ò','ù','â','ê','î','ô','û'].map(accent=><button key={accent} type="button" aria-label={'Ipasok ang '+accent} onPointerDown={event=>event.preventDefault()} onClick={()=>{const input=inputs.current[index],start=input?.selectionStart??item.text.length,end=input?.selectionEnd??start;change(index,{text:item.text.slice(0,start)+accent+item.text.slice(end)});requestAnimationFrame(()=>{input?.focus();input?.setSelectionRange(start+1,start+1);});}}>{accent}</button>)}</div></td><td><CustomInput label={'Paglalarawan para sa babasahin '+(index+1)} maxLength={300} value={item.meaning} onChange={e=>change(index,{meaning:e.target.value})} placeholder="Kahulugan o konteksto"/></td><td><CustomInput label={'Feedback kapag tama sa babasahin '+(index+1)} maxLength={240} value={item.correctCompliment??''} onChange={e=>change(index,{correctCompliment:e.target.value})} placeholder={level==='Beginner'?'Ang galing mo!':level==='Intermediate'?'Mahusay ang pagbasa mo!':'Tama at malinaw ang bigkas mo!'}/></td><td><CustomInput label={'Feedback kapag mali sa babasahin '+(index+1)} maxLength={240} value={item.incorrectCompliment??''} onChange={e=>change(index,{incorrectCompliment:e.target.value})} placeholder={level==='Beginner'?'Ayos lang. Subukan mo ulit!':level==='Intermediate'?'Sanayin pa natin ang salita.':'Balikan ang bigkas at subukan muli.'}/></td><td>{item.text.trim()&&<div className="tra-table-audio"><StressReadingText className="tra-reading-text" text={item.text}/><TTSButton text={item.text} rate={1} label="Pakinggan · 1x"/><SlowTTSButton text={item.text}/></div>}</td><td>{items.length>1&&<button className="tra-secondary" type="button" aria-label={'Alisin ang babasahin '+(index+1)} onClick={()=>{setItems(values=>values.filter((_,i)=>i!==index));setItemPage(current=>Math.min(current,Math.max(1,Math.ceil((items.length-1)/PAGE_SIZE))));}}>Alisin</button>}</td></tr>;})}</tbody></table></div><TablePager page={itemPage} pages={Math.max(1,Math.ceil(items.length/PAGE_SIZE))} total={items.length} onChange={setItemPage} label="Mga pahina ng babasahin"/> <button type="button" className="tra-secondary" disabled={items.length>=30} onClick={()=>{setItems(values=>[...values,{text:'',meaning:''}]);setItemPage(Math.ceil((items.length+1)/PAGE_SIZE));}}>+ Magdagdag ng babasahin ({items.length}/30)</button>
 <button type="submit" className="tra-primary">{busy?(editing?'Sine-save…':'Ibinibigay…'):(editing?'I-save ang Pagbabago':'Ibigay sa klase')}</button>
 </fieldset></form>{error&&<p role="alert" className="tra-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 </section>
 <section className="tra-panel tra-assigned-panel"><div className="tra-section-heading"><div className="tra-heading-icon tra-heading-icon-green"><ClipboardList aria-hidden size={19}/></div><div><span className="tra-kicker">Aklatan ng klase</span><h2>Mga Gawaing Ibinigay</h2><p>Hanapin, i-edit, o tingnan ang resulta ng mga naitalagang gawain.</p></div><span className="tra-count"><b>{filteredActivities.length}</b> {filteredActivities.length===1?'gawain':'gawain'}</span></div><label className="tra-search-wrap"><span className="sr-only">Hanapin ang gawain</span><Search aria-hidden size={18}/><input type="search" value={search} onChange={event=>{setSearch(event.target.value);setActivityPage(1);}} placeholder="Hanapin sa pamagat o klase…"/></label>
 <div className="tra-items-table-wrap tra-activity-table-wrap"><table className="tra-items-table tra-activity-table"><caption className="sr-only">Mga gawaing ibinigay sa mga klase</caption><thead><tr><th>Pamagat</th><th>Klase at antas</th><th>Uri</th><th>Babasahin</th><th>Takdang araw</th><th>Mga aksyon</th></tr></thead><tbody>{filteredActivities.slice((visibleActivityPage-1)*PAGE_SIZE,visibleActivityPage*PAGE_SIZE).map(activity=><tr key={activity.id}><th scope="row">{activity.title}</th><td>{data?.sections.find(s=>s.id===activity.section_id)?.name??'Klase'} · {READING_LEVEL_OPTIONS.find(o=>o.value===activity.level)?.label}</td><td><span className="tra-badge">{activity.delivery==='homework'?'Takdang-Aralin':'Pagsasanay'}</span></td><td>{activity.items.length}</td><td>{activity.due_at?new Date(activity.due_at).toLocaleString('fil-PH',{timeZone:'Asia/Manila'}):'—'}</td><td><div className="tra-actions"><button className="tra-primary" type="button" disabled={busy} onClick={()=>setResults(activity.id)}>Mga resulta</button><button className="tra-secondary" type="button" disabled={busy} onClick={()=>{setEditing(activity.id);setId(activity.id);setTitle(activity.title);setSection(activity.section_id);setLevel(activity.level);setType(activity.activity_type);setDelivery(activity.delivery);setDue(activity.due_at?new Date(activity.due_at).toISOString().slice(0,16):'');setItems(activity.items);setItemPage(1);window.scrollTo({top:0,behavior:'smooth'});}}>I-edit</button><button className="tra-secondary" type="button" disabled={busy} onClick={()=>void archive(activity)}>Itago</button></div></td></tr>)}</tbody></table></div>
 {data&&!filteredActivities.length&&<p>{search?'Walang tugmang gawain.':'Wala ka pang ibinibigay na gawain sa pagbasa.'}</p>}<TablePager page={visibleActivityPage} pages={activityPages} total={filteredActivities.length} onChange={setActivityPage} label="Mga pahina ng gawain"/>
 </section></div></div>;
}
