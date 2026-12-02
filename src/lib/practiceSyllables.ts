// Display-only Filipino syllabification. Stored targets/audio/answers stay intact.
const isVowel=(token:string)=>/^[aeiou]$/i.test(token.normalize('NFD').replace(/\p{M}/gu,''));
const BORROWED_ONSETS=new Set(['br','tr','kr','pr','gr','dr','bl','pl','kl','gl','fl','fr']);
// Reviewed common exceptions distinguish a borrowed cluster from a prefix/root boundary.
const REVIEWED:Record<string,string[]>={langaw:['la','ngaw'],mangga:['mang','ga'],langgam:['lang','gam'],sanga:['sa','nga'],bangin:['ba','ngin'],ngipin:['ngi','pin'],ngayon:['nga','yon'],tanglaw:['tang','law'],aklat:['ak','lat'],nagbasa:['nag','ba','sa'],paglalaro:['pag','la','la','ro'],libro:['li','bro'],sobre:['so','bre'],litro:['li','tro'],okra:['o','kra'],eskwela:['es','kwe','la']};
function segment(word:string):string[]{
 word=word.normalize('NFC');
 const key=word.toLocaleLowerCase('fil-PH').normalize('NFD').replace(/\p{M}/gu,'');
 const reviewed=REVIEWED[key];
 if(reviewed){let offset=0;return reviewed.map(part=>{const value=Array.from(word).slice(offset,offset+part.length).join('');offset+=part.length;return value;});}
 // NG is one consonant token: la-ngaw, sa-nga; NG+G remains mang-ga.
 const tokens=word.match(/ng|[\s\S]/giu)||[],out:string[]=[];
 let start=0;
 while(start<tokens.length){
  let vowel=start;while(vowel<tokens.length&&!isVowel(tokens[vowel]))vowel++;
  if(vowel===tokens.length){const tail=tokens.slice(start).join('');if(out.length)out[out.length-1]+=tail;else out.push(tail);break;}
  let next=vowel+1;while(next<tokens.length&&!isVowel(tokens[next]))next++;
  if(next===tokens.length){out.push(tokens.slice(start).join(''));break;}
  const between=tokens.slice(vowel+1,next),cluster=between.slice(-2).join('').toLowerCase();
  const onset=between.length===0?0:BORROWED_ONSETS.has(cluster)?2:1;
  const boundary=next-onset;
  out.push(tokens.slice(start,boundary).join(''));start=boundary;
 }
 return out.filter(Boolean);
}
export function getSyllableParts(word='',curated?:string|null):string[]{
 const letters=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}]/gu,'').toLowerCase();
 if(curated&&letters(curated)===letters(word)&&!/[nN]\s*[-·•]\s*[gG]/u.test(curated)){
  return curated.split(/[-·•\s]+/u).filter(Boolean);
 }
 return (word.match(/\p{L}[\p{L}\p{M}]*/gu)||[]).flatMap(segment);
}
export function syllabifyWord(input=''):{syllables:string[];display:string}{
 const text=String(input).trim();
 const display=text.replace(/\p{L}[\p{L}\p{M}]*/gu,word=>segment(word).join('-'));
 return {syllables:getSyllableParts(text),display};
}
export const syllabifyText=(text?:string)=>syllabifyWord(text||'').display;
export default syllabifyText;
