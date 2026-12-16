import {useEffect,useId,useRef,useState} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight} from 'lucide-react';
import {SearchableSelect} from './SearchableSelect';
import './form-controls.css';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function DateTimePicker({value,onChange,label,disabled=false,dateOnly=false,minDate,maxDate,required=false,invalid=false,describedBy,className=''}:{value:string;onChange:(value:string)=>void;label:string;disabled?:boolean;dateOnly?:boolean;minDate?:string;maxDate?:string;required?:boolean;invalid?:boolean;describedBy?:string;className?:string}) {
 const id=useId(),[open,setOpen]=useState(false),root=useRef<HTMLDivElement>(null);
 const [month,setMonth]=useState(()=>(value||today()).slice(0,7));
 const [year,number]=month.split('-').map(Number),first=new Date(Date.UTC(year,number-1,1)).getUTCDay(),days=new Date(Date.UTC(year,number,0)).getUTCDate();
 const todayDate=today();
 useEffect(()=>{if(open&&value)setMonth(value.slice(0,7));},[open,value]);
 useEffect(()=>{if(!open)return;const close=(event:PointerEvent)=>{const target=event.target;if(target instanceof Element&&target.closest('.ll-select-options'))return;if(!root.current?.contains(target as Node))setOpen(false);};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[open]);
 const time=value.split('T')[1] || '17:00';
 function dayValue(day:number){return month+'-'+String(day).padStart(2,'0');}
 function move(offset:number){const next=new Date(Date.UTC(year,number-1+offset,1));setMonth(next.toISOString().slice(0,7));}
 const display=value?new Intl.DateTimeFormat('fil-PH',{dateStyle:'medium',...(dateOnly?{}:{timeStyle:'short'}),timeZone:'Asia/Manila'}).format(new Date(value+(dateOnly?'T00:00:00+08:00':'+08:00'))):'Pumili ng petsa';
 return <div className={`ll-date ${className}`.trim()} ref={root}><button className="ll-date-trigger" type="button" aria-label={value ? label+': '+display : label} aria-describedby={describedBy} aria-invalid={invalid||undefined} aria-required={required||undefined} aria-expanded={open} aria-controls={id} disabled={disabled} onClick={()=>setOpen(v=>!v)}><CalendarDays aria-hidden/>{display}</button>
 {open&&!disabled&&<section id={id} className="ll-calendar" role="dialog" aria-label={label} onKeyDown={event=>{if(event.key==='Escape')setOpen(false);}}>
  <header><button type="button" aria-label="Nakaraang buwan" onClick={()=>move(-1)}><ChevronLeft/></button><strong>{new Intl.DateTimeFormat('fil-PH',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(year,number-1,1)))}</strong><button type="button" aria-label="Susunod na buwan" onClick={()=>move(1)}><ChevronRight/></button></header>
  <div className="ll-calendar-grid">{['Li','Lu','Ma','Mi','Hu','Bi','Sa'].map((d,i)=><span key={i} aria-hidden>{d}</span>)}{Array.from({length:first},(_,i)=><span key={'space'+i}/>)}{Array.from({length:days},(_,i)=>{const day=dayValue(i+1),outOfRange=Boolean((minDate&&day<minDate.slice(0,10))||(maxDate&&day>maxDate.slice(0,10)));return <button type="button" key={i} aria-label={day} aria-pressed={value.slice(0,10)===day} aria-current={day===todayDate?'date':undefined} data-today={day===todayDate||undefined} disabled={outOfRange} onClick={()=>{onChange(day+(dateOnly?'':'T'+time));if(dateOnly)setOpen(false);}}>{i+1}</button>;})}</div>
  {!dateOnly&&<div className="ll-calendar-time"><SearchableSelect label="Oras" value={time.slice(0,2)} onChange={hour=>onChange((value.slice(0,10)||today())+'T'+hour+':'+time.slice(3,5))} options={Array.from({length:24},(_,i)=>({value:String(i).padStart(2,'0'),label:String(i).padStart(2,'0')}))}/><span>:</span><SearchableSelect label="Minuto" value={time.slice(3,5)} onChange={minute=>onChange((value.slice(0,10)||today())+'T'+time.slice(0,2)+':'+minute)} options={Array.from({length:60},(_,i)=>({value:String(i).padStart(2,'0'),label:String(i).padStart(2,'0')}))}/></div>}
  <footer><small>Oras sa Pilipinas</small><button type="button" onClick={()=>{onChange('');setOpen(false);}}>Alisin</button><button type="button" onClick={()=>setOpen(false)}>Tapos</button></footer>
 </section>}
 </div>;
}
