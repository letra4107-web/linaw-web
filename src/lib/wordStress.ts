import {getSyllableParts} from './practiceSyllables';
import KWF_STRESS from '../../server/lib/kwfStressIndex.json';
export interface StressWord {text:string;parts:string[];stressIndex:number|null;suffix:string;prefix:string;}
// Reviewed entries follow the stress and syllable marks in the Pambansang
// Diksiyonaryo. Keep this list deliberate; do not guess stress for every word.
const REVIEWED_STRESS:Record<string,number>={...KWF_STRESS,mais:1};
export function hasExplicitStress(text:string) {
 return /[\u0300\u0301\u0302]/u.test(text.normalize('NFD'));
}
export function hasStressGuide(text:string) {
 return hasExplicitStress(text)||[...text.matchAll(/[\p{L}\p{M}]+/gu)].some(match=>Object.hasOwn(REVIEWED_STRESS,match[0].normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fil-PH')));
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
  if(stressIndex===null)stressIndex=REVIEWED_STRESS[word.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fil-PH')]??null;
  const end=match.index!+word.length,next=tokens[index+1]?.index??text.length;
  result.push({text:word,parts,stressIndex,prefix:index===0?text.slice(0,match.index):'',suffix:text.slice(end,next)});
 });
 return result;
}
