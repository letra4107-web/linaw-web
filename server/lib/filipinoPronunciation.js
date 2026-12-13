// Keep the response compatible with the current Hostinger app shell (v14).
// The next published frontend can move both values together after Hostinger
// actually serves its new bundle.
const REVISION = 'fil-phonetics-v15';
const { syllabifyWord } = require('./syllabify');
const KWF_STRESS = require('./kwfStressIndex.json');
const MODES = Object.freeze(['auto', 'normal', 'slow', 'letter_sound', 'letter_name', 'syllable']);
// These are phonemes, not Abakada syllables: B is /b/, never /ba/ or /bi/.
const LETTER_IPA = Object.freeze({a:'a',e:'e',i:'i',o:'o',u:'u',b:'b',c:'k',d:'d',f:'f',g:'ɡ',h:'h',j:'dʒ',k:'k',l:'l',m:'m',n:'n','ñ':'ɲ',ng:'ŋ',p:'p',q:'k',r:'r',s:'s',t:'t',v:'v',w:'w',x:'ks',y:'j',z:'z'});
// Modern Filipino alphabet names are available only through an explicit mode.
// Reading lessons default to sounds, including the five monophthong vowels.
const LETTER_NAME_IPA = Object.freeze({a:'eɪ',b:'bi',c:'si',d:'di',e:'i',f:'ɛf',g:'dʒi',h:'eɪtʃ',i:'aɪ',j:'dʒeɪ',k:'keɪ',l:'ɛl',m:'ɛm',n:'ɛn','ñ':'ˈɛɲe',ng:'ɛn dʒi',o:'o',p:'pi',q:'kju',r:'aɾ',s:'ɛs',t:'ti',u:'ju',v:'vi',w:'ˈdobol ju',x:'ɛks',y:'waɪ',z:'zi'});
// Primary reference: Diksiyonaryo.ph's marked Filipino headwords. Homographs
// use the beginner lesson sense (batà = child, áso = dog, akó = pronoun).
const WORD_IPA = Object.freeze({ako:'ʔaˈko',aso:'ˈʔaso',bata:'ˈbataʔ',bahay:'ˈbahaj',guro:'ˈɡuɾoʔ',paaralan:'ˌpaʔaɾaˈlan',ngipin:'ˈŋipin',mga:'maˈŋa',ng:'naŋ'});
// KWF marks these homographs with different stress. Eleven v4 accepts inline
// IPA, so each marked spelling keeps its intended stress without changing the
// text shown to the learner or the target used for recognition scoring.
// ElevenLabs receives plain Filipino respellings here: IPA written between
// slashes was read as English text (not as phonemes), e.g. mais sounded like
// “mice”. Hyphens keep adjacent vowels in separate syllables.
const MARKED_WORD_IPA = Object.freeze({'búkas':'ˈbukas','bukás':'buˈkas'});
const MARKED_WORD_READING = Object.freeze({ubo:'úbo',anak:'ának',mani:'maní',mais:'ma-ís'});
const MARKED_WORD_SYLLABLE_READING = Object.freeze({ubo:'ú-bo',anak:'á-nak',mani:'ma-ní',mais:'ma-ís'});
const WORD_SYLLABLES = Object.freeze({ako:['a','ko'],aso:['a','so'],bata:['ba','ta'],bahay:['ba','hay'],guro:['gu','ro'],paaralan:['pa','a','ra','lan'],ngipin:['ngi','pin'],mga:['ma','nga'],kamusta:['ka','mus','ta'],ubo:['u','bo'],anak:['a','nak'],mani:['ma','ni'],mais:['ma','is']});
const CONSONANTS = ['b','c','k','d','g','h','j','l','m','n','ng','p','q','r','s','t','w','x','y','f','v','z','ñ'];
const VOWELS = ['a','e','i','o','u'];
const canonical = text => String(text ?? '').normalize('NFC').trim().replace(/\s+/gu,' ');
const lower = text => canonical(text).toLocaleLowerCase('fil-PH');
const tokenPart = text => text.replaceAll('ñ','ny');
const soundToken = key => `linawtunog${tokenPart(key)}`;
const nameToken = key => `linawngalan${tokenPart(key)}`;
const syllableToken = key => `linawpantig${tokenPart(key)}`;
const wordToken = key => `linawsalita${tokenPart(key)}`;

function isSyllable(text) {
  return /^(?:ng|[bcdfghjklmnñpqrstvwxyz])?[aeiou](?:ng|[bcdfghjklmnñpqrstvwxyz])?$/u.test(text);
}
function syllableIpa(text) {
  // The English homograph "law" is pronounced with a different vowel. The
  // Filipino coda /w/ in i-law is closer to [aʊ], so keep this as explicit
  // IPA instead of letting a provider dictionary fall back to English text.
  if (text === 'law') return 'laʊ';
  return text.replace(/ng/g,'ŋ').replace(/ñ/g,'ɲ').replace(/g/g,'ɡ').replace(/r/g,'ɾ').replace(/y/g,'j').replace(/c|q/g,'k').replace(/x/g,'ks');
}
function classifyFilipinoInput(value) {
  const text = lower(value);
  if (Object.hasOwn(LETTER_IPA,text)) return 'letter';
  if (text === 'mga') return 'word'; // two syllables, despite only one written vowel
  if (isSyllable(text)) return 'syllable';
  if (/^[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)*$/u.test(text)) return 'word';
  return /[.!?](?:[”"')\]]|\s|$)/u.test(text) ? 'sentence' : 'phrase';
}
function syllabifyFilipinoWord(word) {
  const key=lower(word);if(WORD_SYLLABLES[key])return WORD_SYLLABLES[key];
  return syllabifyWord(key);
}
function withKwfStress(word) {
  const key=lower(word),target=KWF_STRESS[key];
  if(!Number.isInteger(target)||/[\u0300\u0301\u0302]/u.test(word.normalize('NFD')))return word;
  const syllables=syllabifyFilipinoWord(word);
  if(target<0||target>=syllables.length)return word;
  let start=0;for(let index=0;index<target;index++)start+=Array.from(syllables[index]).filter(char=>/[\p{L}\p{M}]/u.test(char)).length;
  const length=Array.from(syllables[target]).filter(char=>/[\p{L}\p{M}]/u.test(char)).length;
  const chars=Array.from(word);let letterIndex=0,lastVowel=-1;
  for(let index=0;index<chars.length;index++){
    if(!/[\p{L}\p{M}]/u.test(chars[index]))continue;
    if(letterIndex>=start&&letterIndex<start+length&&/[aeiou]/iu.test(chars[index]))lastVowel=index;
    letterIndex++;
  }
  if(lastVowel<0)return word;
  chars[lastVowel]=(chars[lastVowel]+'\u0301').normalize('NFC');
  return chars.join('');
}
function prepareUnit(original, mode) {
  const key = lower(original);
  const inputType = classifyFilipinoInput(original);
  if (mode === 'letter_sound' || mode === 'letter_name') {
    if (!Object.hasOwn(LETTER_IPA,key)) throw Object.assign(new Error('Pumili ng isang titik o NG para sa tunog ng letra.'),{status:400});
    return {text:mode==='letter_name'?nameToken(key):soundToken(key),inputType:'letter',ipa:mode==='letter_name'?LETTER_NAME_IPA[key]:LETTER_IPA[key]};
  }
  if (Object.hasOwn(MARKED_WORD_IPA,key)) return {text:`/${MARKED_WORD_IPA[key]}/`,inputType:'word',ipa:MARKED_WORD_IPA[key]};
  if (Object.hasOwn(MARKED_WORD_READING,key)) return {text:MARKED_WORD_READING[key],inputType:'word',ipa:null};
  if (key === 'ng' && (mode === 'normal' || mode === 'slow')) return {text:wordToken('ng'),inputType:'word',ipa:WORD_IPA.ng};
  if (inputType === 'letter') return {text:soundToken(key),inputType,ipa:LETTER_IPA[key]};
  if (Object.hasOwn(WORD_IPA,key)) return {text:`/${WORD_IPA[key]}/`,inputType:'word',ipa:WORD_IPA[key]};
  if(inputType==='word'&&Number.isInteger(KWF_STRESS[key]))return {text:withKwfStress(original),inputType,ipa:null};
  if (inputType === 'syllable') return {text:syllableToken(key),inputType,ipa:syllableIpa(key)};
  // Dictionary entries are scoped tokens, avoiding accidental replacement of
  // letter names or abbreviations elsewhere in a sentence. Retain deliberate
  // diacritics and punctuation, including glottal-stop hyphens (nag-aaral).
  const text = canonical(original).replace(/[\p{L}\p{M}]+/gu,word=>{
    const normalized=lower(word);
    if (Object.hasOwn(MARKED_WORD_IPA,normalized)) return `/${MARKED_WORD_IPA[normalized]}/`;
    if (Object.hasOwn(MARKED_WORD_READING,normalized)) return MARKED_WORD_READING[normalized];
    if (Object.hasOwn(WORD_IPA,normalized)) return `/${WORD_IPA[normalized]}/`;
    // Kamusta is kept as a Filipino word, never an English sound spelling.
    return normalized==='kamusta'?'kamusta':withKwfStress(word);
  });
  return {text,inputType,ipa:null};
}

/** Only provider text is rewritten. Callers retain originalText for display and grading. */
function prepareFilipinoPronunciation(value,{mode='auto',syllables}={}) {
  if (!MODES.includes(mode)) throw Object.assign(new Error('Hindi wastong paraan ng pagbigkas.'),{status:400});
  const originalText=canonical(value);
  if (!originalText) throw Object.assign(new Error('Kailangan ang tekstong babasahin.'),{status:400});
  if(mode==='syllable'&&!syllables)syllables=(originalText.match(/[\p{L}\p{M}]+/gu)||[]).flatMap(syllabifyFilipinoWord);
  if (syllables) {
    if(!Array.isArray(syllables)||!syllables.length||syllables.length>12||syllables.some(s=>typeof s!=='string'||!s.trim()))throw Object.assign(new Error('Ilagay ang wastong mga pantig, hanggang 12 sa isang pagbasa.'),{status:400});
    const units=syllables.map(s=>prepareUnit(s,'syllable'));
    if (units.length > 1 && units.some(unit => unit.inputType === 'letter' && !/^[aeiou]$/u.test(unit.ipa))) {
      throw Object.assign(new Error('Kailangan ng patinig sa bawat pantig.'), {status:400});
    }
    const key=lower(originalText);
    if(['ubo','anak','mani','mais'].includes(key)&&WORD_SYLLABLES[key]?.length===units.length){
      const text=MARKED_WORD_SYLLABLE_READING[key];
      const segmentOffsets=[0,text.indexOf('-')+1];
      return {originalText,text,inputType:'syllables',mode:'syllable',units,segmentOffsets,revision:REVISION};
    }
    // A standalone syllable must use its reviewed IPA dictionary token. Raw
    // text such as "law" can otherwise be interpreted as the English word.
    if(units.length===1&&units[0].inputType==='syllable'){
      // A direct IPA transcription avoids a stale dictionary entry turning a
      // Filipino syllable into an English homograph (notably law in i-law).
      const text=lower(originalText)==='law'?`/${units[0].ipa}/`:syllableToken(lower(originalText));
      return {originalText,text,inputType:'syllables',mode:'syllable',units,segmentOffsets:[0],revision:REVISION};
    }
    // Speak each word in context as a whole. Sending "ba, ta" teaches two
    // isolated syllables and makes the model add a pause and reset the stress.
    // Keep the display syllables and align them to the original word's letters.
    if(!/\s/u.test(originalText)){
      if(key==='mga')return {originalText,text:`/${WORD_IPA.mga}/`,inputType:'syllables',mode:'syllable',units,segmentOffsets:[1,4],revision:REVISION};
      const letters=Array.from(originalText),plainLetters=[];
      letters.forEach((char,index)=>{if(/[\p{L}\p{M}]/u.test(char)){const normalized=char.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fil-PH');for(const letter of normalized)plainLetters.push({letter,index});}});
      const expected=syllables.map(part=>part.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fil-PH')).join('');
      if(plainLetters.map(item=>item.letter).join('')===expected){
        const segmentOffsets=[];let cursor=0;
        for(const part of syllables){segmentOffsets.push(plainLetters[cursor].index);cursor+=part.normalize('NFD').replace(/\p{M}/gu,'').length;}
        return {originalText,text:withKwfStress(originalText),inputType:'syllables',mode:'syllable',units,segmentOffsets,revision:REVISION};
      }
    }
    const segmentOffsets=[];let offset=0;
    units.forEach((unit,i)=>{segmentOffsets.push(offset);offset+=unit.text.length+(i<units.length-1?2:0);});
    return {originalText,text:units.map(u=>u.text).join(', '),inputType:'syllables',mode:'syllable',units,segmentOffsets,revision:REVISION};
  }
  const unit=prepareUnit(originalText,mode);
  return {originalText,...unit,mode:unit.inputType==='letter'&&mode!=='letter_name'?'letter_sound':mode,revision:REVISION};
}

function pronunciationRules() {
  const rules=new Map();
  const phoneme=(key,ipa)=>rules.set(key,{string_to_replace:key,type:'phoneme',alphabet:'ipa',phoneme:ipa});
  for (const [key,ipa] of Object.entries(LETTER_IPA)) phoneme(soundToken(key),ipa);
  for (const [key,ipa] of Object.entries(LETTER_NAME_IPA)) phoneme(nameToken(key),ipa);
  for (const [key,ipa] of Object.entries(WORD_IPA)) phoneme(wordToken(key),ipa);
  // Finite Filipino CV / VC / CVC inventory, including NG as one consonant.
  // Generate once when provisioning the dictionary, never for each learner.
  for (const onset of ['',...CONSONANTS]) for (const vowel of VOWELS) for (const coda of ['',...CONSONANTS]) {
    const key=onset+vowel+coda;phoneme(syllableToken(key),syllableIpa(key));
  }
  return [...rules.values()];
}
module.exports={REVISION,MODES,LETTER_IPA,LETTER_NAME_IPA,WORD_IPA,MARKED_WORD_IPA,MARKED_WORD_READING,WORD_SYLLABLES,classifyFilipinoInput,prepareFilipinoPronunciation,pronunciationRules};
