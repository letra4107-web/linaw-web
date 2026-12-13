import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';
import { filterSelectOptions, type SelectOption } from './selectOptions';
import './form-controls.css';

interface Props {
 value:string; onChange:(value:string)=>void; options:SelectOption[];
 label?:string; placeholder?:string; disabled?:boolean; id?:string; clearable?:boolean; invalid?:boolean;
 required?:boolean; autoFocus?:boolean; describedBy?:string;
}
export function SearchableSelect({value,onChange,options,label,placeholder,disabled=false,id,required=false,autoFocus=false,describedBy,clearable=false,invalid=false}:Props) {
 placeholder=placeholder ?? 'Pumili ng pagpipilian';
 const generated=useId(),listId=generated+'-list',inputId=id || generated;
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[active,setActive]=useState(0);
 const [position,setPosition]=useState<CSSProperties>({});
 const root=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null),menu=useRef<HTMLUListElement>(null);
 const filtered=filterSelectOptions(options,query);
 useLayoutEffect(()=>{
  if(!open || disabled)return;
  const align=()=>{
   const element=root.current;if(!element)return;
   const rect=element.getBoundingClientRect(),height=Math.min(250,Math.max(120,innerHeight-rect.bottom-16));
   const above=innerHeight-rect.bottom<140&&rect.top>200;
   setPosition({position:'fixed',left:Math.max(8,Math.min(rect.left,innerWidth-Math.min(rect.width,innerWidth-16)-8)),right:'auto',top:above?'auto':rect.bottom+6,bottom:above?innerHeight-rect.top+6:'auto',width:Math.min(rect.width,innerWidth-16),maxHeight:above?Math.min(250,rect.top-16):height,zIndex:10000});
  };
  align();window.addEventListener('resize',align);window.addEventListener('scroll',align,true);
  return()=>{window.removeEventListener('resize',align);window.removeEventListener('scroll',align,true);};
 },[open,disabled]);
 useEffect(()=>{
  if(!open)return;
  const close=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node)&&!menu.current?.contains(event.target as Node))setOpen(false);};
  document.addEventListener('pointerdown',close);
  return()=>document.removeEventListener('pointerdown',close);
 },[open]);
 useEffect(()=>{if(open)document.getElementById(listId+'-'+active)?.scrollIntoView({block:'nearest'});},[active,open,listId]);
 const choose=(option:SelectOption)=>{
  if(disabled || input.current?.matches(':disabled'))return;
  onChange(option.value);setQuery('');setOpen(false);input.current?.focus();
 };
 const list=open&&!disabled&&<ul ref={menu} id={listId} role="listbox" aria-label={label || 'Mga pagpipilian'} className="ll-select-options" style={position}>
  {clearable&&value&&<li role="option" aria-selected={false} onPointerDown={event=>event.preventDefault()} onClick={()=>{onChange('');setQuery('');setOpen(false);input.current?.focus();}}>Alisin ang napili</li>}
  {filtered.map((option,index)=><li key={option.value} id={listId+'-'+index} role="option" aria-selected={value===option.value} data-active={index===active||undefined} onPointerDown={event=>event.preventDefault()} onMouseMove={()=>setActive(index)} onClick={()=>choose(option)}><span>{option.label}</span>{value===option.value&&<Check size={16} aria-hidden="true"/>}</li>)}
  {!filtered.length&&<li role="presentation">Walang tugma.</li>}
 </ul>;
 return <div className="ll-select" ref={root} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget)&&!menu.current?.contains(event.relatedTarget))setOpen(false);}}>
  <div className="ll-select-control" aria-invalid={invalid||undefined}><Search aria-hidden size={17}/>
   <input ref={input} id={inputId} role="combobox" aria-label={label} aria-describedby={describedBy} aria-invalid={invalid||undefined} aria-required={required} aria-expanded={open&&!disabled} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={open&&filtered[active]?listId+'-'+active:undefined} disabled={disabled} autoFocus={autoFocus} autoComplete="off" placeholder={placeholder} value={open?query:options.find(option=>option.value===value)?.label || ''}
    onFocus={event=>{setQuery('');setActive(0);event.currentTarget.select();}} onClick={()=>setOpen(true)}
    onChange={event=>{setQuery(event.target.value);setActive(0);setOpen(true);}}
    onKeyDown={event=>{
     if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();setOpen(false);}
     if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();setOpen(true);setActive(index=>open?Math.max(0,Math.min(filtered.length-1,index+(event.key==='ArrowDown'?1:-1))):0);}
     if(event.key==='Enter'&&open){event.preventDefault();if(filtered[active])choose(filtered[active]);}
    }}/>
   <button type="button" disabled={disabled} aria-label={'Buksan: '+(label || 'mga pagpipilian')} tabIndex={-1} onPointerDown={event=>event.preventDefault()} onClick={()=>{if(open)setOpen(false);else {input.current?.focus();setOpen(true);}}}><ChevronDown aria-hidden size={18}/></button>
  </div>
  {list&&createPortal(list,root.current?.closest('dialog[open]') || document.body)}
 </div>;
}
