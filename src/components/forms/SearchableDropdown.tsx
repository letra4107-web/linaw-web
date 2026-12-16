import {Children,isValidElement,useState,type ReactNode,type SelectHTMLAttributes,type ChangeEvent} from 'react';
import {SearchableSelect} from './SearchableSelect';
import type {SelectOption} from './selectOptions';
function text(value:ReactNode):string {return Children.toArray(value).map(child=>isValidElement<{children?:ReactNode}>(child)?text(child.props.children):String(child)).join('');}
/** Existing controlled forms retain their value handlers while all visible
 * dropdowns share the searchable, keyboard-accessible control. */
export function SearchableDropdown({children,value,defaultValue,onChange,disabled,id,required,className,autoFocus,clearable=false,...props}:SelectHTMLAttributes<HTMLSelectElement> & {clearable?:boolean}) {
 const [localValue,setLocalValue]=useState(String(defaultValue??''));
 const options:SelectOption[]=Children.toArray(children).flatMap(child=>{
  if(!isValidElement<{value?:string|number;children?:ReactNode;disabled?:boolean}>(child)||child.props.disabled)return [];
  return [{value:String(child.props.value??text(child.props.children)),label:text(child.props.children)}];
 });
 return <div className={className}><SearchableSelect id={id} value={value===undefined?localValue:String(value)} disabled={disabled} required={required} autoFocus={autoFocus} clearable={clearable} invalid={Boolean(props['aria-invalid'])} describedBy={props['aria-describedby']} label={props['aria-label']} options={options} onChange={next=>{setLocalValue(next);onChange?.({target:{value:next},currentTarget:{value:next}} as ChangeEvent<HTMLSelectElement>);}}/></div>;
}
