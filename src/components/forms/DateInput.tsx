import type {ChangeEvent,InputHTMLAttributes} from 'react';
import {DateTimePicker} from './DateTimePicker';
import {SearchableSelect} from './SearchableSelect';
export function DateInput({type,value,onChange,disabled,id,min,max,...props}:InputHTMLAttributes<HTMLInputElement>) {
 const current=String(value||'');
 const className=props.className||'';
 const required=Boolean(props.required),invalid=Boolean(props['aria-invalid']),describedBy=props['aria-describedby'];
 const currentYear=new Intl.DateTimeFormat('en',{timeZone:'Asia/Manila',year:'numeric'}).format(new Date());
 const update=(next:string)=>{if(next&&((min&&next<String(min))||(max&&next>String(max))))return;onChange?.({target:{value:next},currentTarget:{value:next}} as ChangeEvent<HTMLInputElement>);};
 if(type==='time') {
  const options=Array.from({length:96},(_,i)=>{const value=String(Math.floor(i/4)).padStart(2,'0')+':'+String(i%4*15).padStart(2,'0');return {value,label:value};});
  if(current&&!options.some(o=>o.value===current))options.push({value:current,label:current});
  return <SearchableSelect id={id} value={current} onChange={update} disabled={disabled} required={required} invalid={invalid} describedBy={describedBy} label={props['aria-label']} options={[{value:'',label:'Walang oras'},...options.sort((a,b)=>a.value.localeCompare(b.value))]}/>;
 }
 if(type==='month') {
  const [year,month]=current.split('-'),first=Number(String(min||'1900').slice(0,4)),last=Number(String(max||'2200').slice(0,4));
  return <div className={`ll-month ${className}`.trim()} aria-describedby={describedBy}><SearchableSelect label="Buwan" value={month||'01'} disabled={disabled} required={required} invalid={invalid} describedBy={describedBy} onChange={v=>update((year||currentYear)+'-'+v)} options={Array.from({length:12},(_,i)=>({value:String(i+1).padStart(2,'0'),label:new Intl.DateTimeFormat('fil-PH',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,i,1)))}))}/><SearchableSelect label="Taon" value={year||currentYear} disabled={disabled} required={required} invalid={invalid} describedBy={describedBy} onChange={v=>update(v+'-'+(month||'01'))} options={Array.from({length:last-first+1},(_,i)=>({value:String(first+i),label:String(first+i)}))}/></div>;
 }
 return <DateTimePicker value={current} onChange={update} label={props['aria-label']||'Pumili ng petsa'} disabled={disabled} required={required} invalid={invalid} describedBy={describedBy} className={className} dateOnly={type==='date'} minDate={min==null?undefined:String(min)} maxDate={max==null?undefined:String(max)}/>;
}
