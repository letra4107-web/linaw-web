import {getSyllableParts} from './practiceSyllables';
export interface StressWord {text:string;parts:string[];stressIndex:number|null;suffix:string;prefix:string;}
export function hasExplicitStress(text:string) {
 return /[\u0300\u0301\u0302]/u.test(text.normalize('NFD'));
}
/** A grave accent marks a final glottal stop with penultimate stress; an acute
 * or circumflex marks the stressed vowel. Never guess stress for unmarked text. */
export function stressWords(text:string):StressWord[] {
 text=text.normalize('NFC');
 const result:StressWord[]=[];
 const tokens=[...text.normalize('NFC').matchAll(/[\p{L}\p{M}]+/gu)];
 tokens.forEach((match,index)=>{
  const word=match[0],parts=getSyllableParts(word);
  let stressIndex:number|null=null;
  parts.forEach((part,i)=>{if(/[\u0301\u0302]/u.test(part.normalize('NFD')))stressIndex=i;});
  if(stressIndex===null&&/\u0300/u.test(word.normalize('NFD')))stressIndex=Math.max(0,parts.length-2);
  const end=match.index!+word.length,next=tokens[index+1]?.index??text.length;
  result.push({text:word,parts,stressIndex,prefix:index===0?text.slice(0,match.index):'',suffix:text.slice(end,next)});
 });
 return result;
}
