const test=require('node:test'),assert=require('node:assert/strict');
const {LETTER_IPA,WORD_IPA,classifyFilipinoInput,prepareFilipinoPronunciation:prepare,pronunciationRules}=require('../lib/filipinoPronunciation');
const {createFilipinoSpeech}=require('../lib/filipinoSpeech');
const fs=require('node:fs'),path=require('node:path');

test('all required upper/lower vowels and consonants resolve to sounds without a teaching vowel',()=>{
 const rules=new Map(pronunciationRules().map(r=>[r.string_to_replace,r.phoneme]));
 for(const letter of ['A','E','I','O','U','B','K','D','G','H','L','M','N','NG','P','R','S','T','W','Y'])for(const text of [letter,letter.toLowerCase()]){
  const result=prepare(text);assert.equal(result.inputType,'letter');assert.equal(result.ipa,LETTER_IPA[letter.toLowerCase()]);assert.equal(rules.get(result.text),result.ipa);assert.equal(result.originalText,text);
  if(!/^[AEIOU]$/.test(letter))assert.doesNotMatch(result.ipa,/[aeiouəɛʌ]/u,letter);
 }
 assert.equal(prepare('B').ipa,'b');assert.equal(prepare('B',{mode:'letter_name'}).ipa,'bi');
 assert.notEqual(prepare('NG').text,prepare('ng',{mode:'normal'}).text);assert.equal(prepare('ng',{mode:'normal'}).ipa,'naŋ');
});
test('syllable rules cover BA/KA grids and keep NG as a single consonant',()=>{
 const rules=new Map(pronunciationRules().map(r=>[r.string_to_replace,r.phoneme]));
 for(const text of ['BA','BE','BI','BO','BU','KA','KE','KI','KO','KU','NGA','NGI','PIN']){
  const result=prepare(text);assert.equal(result.inputType,'syllable');assert.equal(rules.get(result.text),result.ipa);
 }
 assert.equal(prepare('NGI').ipa,'ŋi');
 const result=prepare('Mga',{mode:'syllable'});assert.equal(result.units.length,2);assert.deepEqual(result.units.map(u=>u.ipa),['ma','ŋa']);
 assert.equal(prepare('Paaralan',{mode:'syllable'}).units.length,4);
 assert.throws(()=>prepare('B A',{mode:'syllable',syllables:['B','A']}),e=>e.status===400);
});
test('word/phrase/sentence processing preserves display targets and intentional word boundaries',()=>{
 for(const text of ['Ako','Aso','Bata','Bahay','Guro','Paaralan','Ngipin','Mga','Kamusta','Ako ay nag-aaral magbasa.','Ang bata ay masayang nagbabasa.']){
  const result=prepare(text);assert.equal(result.originalText,text);assert.ok(result.text);
 }
 assert.equal(classifyFilipinoInput('Mga'),'word');assert.equal(classifyFilipinoInput('ang bata'),'phrase');assert.equal(classifyFilipinoInput('Ang bata ay masayang nagbabasa.'),'sentence');
 assert.match(prepare('Ako ay nag-aaral magbasa.').text,/nag-aaral/);
 assert.equal(WORD_IPA.mga,'maˈŋa');assert.equal(WORD_IPA.ngipin,'ˈŋipin');
 assert.throws(()=>prepare('BA',{mode:'letter_sound'}),e=>e.status===400);
 assert.throws(()=>prepare('a',{mode:'unknown'}),e=>e.status===400);
});
test('KWF marked homographs receive distinct IPA stress without rewriting learner text',()=>{
 for(const [word,ipa] of [['búkas','/ˈbukas/'],['bukás','/buˈkas/']]){
  const result=prepare(word);assert.equal(result.originalText,word);assert.equal(result.text,ipa);assert.equal(result.ipa,ipa.slice(1,-1));
 }
 const phrase=prepare('Búkas ang pinto.');assert.match(phrase.text,/\/ˈbukas\//);assert.equal(phrase.originalText,'Búkas ang pinto.');
 const open=prepare('Bukás ang pinto.');assert.match(open.text,/\/buˈkas\//);
});
test('mani and mais use Filipino respelling and retain final stress in whole-word and syllable audio',()=>{
 for(const [word,reading,syllableReading,syllables,offsets] of [['mani','maní','ma-ní',['ma','ni'],[0,3]],['mais','ma-ís','ma-ís',['ma','is'],[0,3]]]){
  const whole=prepare(word);assert.equal(whole.text,reading);assert.equal(whole.originalText,word);
  const parts=prepare(word,{mode:'syllable'});assert.deepEqual(parts.units.map(unit=>unit.text),syllables.map(part=>`linawpantig${part}`));assert.equal(parts.text,syllableReading);assert.deepEqual(parts.segmentOffsets,offsets);
 }
});
test('ubo and anak receive reviewed stress in whole-word and syllable audio',()=>{
 for(const [word,reading,syllableReading] of [['ubo','úbo','ú-bo'],['anak','ának','á-nak']]){
  assert.equal(prepare(word).text,reading);
  const parts=prepare(word,{mode:'syllable'});assert.equal(parts.text,syllableReading);assert.deepEqual(parts.segmentOffsets,[0,2]);
 }
 assert.equal(prepare('bata',{mode:'syllable'}).text,'báta');
 assert.equal(prepare('saging',{mode:'syllable'}).text,'ságing');
});
test('syllable playback sends Filipino respellings for mani and mais with aligned syllables',async()=>{
 for(const [word,reading,offset] of [['mani','ma-ní',3],['mais','ma-ís',3]]){
  let request;const service=createFilipinoSpeech({reviewedRegistry:{entries:{}},apiKey:'qa',voiceId:'voice',fetchImpl:async(_url,options)=>{request=JSON.parse(options.body);const chars=[...request.text];return {ok:true,json:async()=>({audio_base64:'bXAz',alignment:{characters:chars,character_start_times_seconds:chars.map((_,index)=>index*.02)}})};}});
  const result=await service.speak(word,{mode:'syllable'});assert.equal(request.text,reading);assert.equal(result.timepoints.length,2);assert.ok(result.timepoints[1].timeSeconds>result.timepoints[0].timeSeconds);assert.equal(result.timepoints[1].timeSeconds,offset*.02);
 }
});
test('syllable playback sends other words whole and aligns their syllables without comma pauses',()=>{
 for(const [word,parts,offsets] of [['bata',['ba','ta'],[0,2]],['maikli',['ma','ik','li'],[0,2,4]],['araw-araw',['a','raw','a','raw'],[0,1,5,6]]]){
  const result=prepare(word,{mode:'syllable',syllables:parts});assert.equal(result.text.normalize('NFD').replace(/\p{M}/gu,''),word);assert.deepEqual(result.segmentOffsets,offsets);assert.equal(result.units.length,parts.length);
 }
});
test('a standalone Filipino syllable uses its phoneme token instead of an English homograph',()=>{
 const result=prepare('law',{mode:'syllable'});
 assert.equal(result.text,'/laʊ/');
 assert.equal(result.units[0].ipa,'laʊ');
 const rules=new Map(pronunciationRules().map(rule=>[rule.string_to_replace,rule.phoneme]));
 assert.equal(rules.has(result.text),false);
});
test('ilaw keeps first-syllable stress and its final aw syllable uses Filipino IPA',()=>{
 const whole=prepare('ilaw');
 assert.equal(whole.text,'ílaw');
 const syllables=prepare('ilaw',{mode:'syllable'});
 assert.deepEqual(syllables.units.map(unit=>unit.ipa),['i','laʊ']);
 assert.equal(syllables.segmentOffsets[0],0);
 assert.equal(syllables.segmentOffsets[1],1);
});
test('all curriculum words keep complete syllable timing and use phoneme tokens for isolated syllables',()=>{
 const words=require('../../tests/fixtures/filipino-curriculum-words.json');
 for(const word of words){
  const result=prepare(word,{mode:'syllable'});
  assert.equal(result.segmentOffsets.length,result.units.length,word);
  if(result.units.length===1&&result.units[0].inputType==='syllable'&&word.toLocaleLowerCase('fil-PH')==='law')assert.equal(result.text,'/laʊ/',word);
  else if(result.units.length===1&&result.units[0].inputType==='syllable')assert.equal(result.text,`linawpantig${word.toLocaleLowerCase('fil-PH')}`,word);
  else if(!['mga','mani','mais','ubo','anak'].includes(word.toLocaleLowerCase('fil-PH')))assert.equal(result.text.normalize('NFD').replace(/\p{M}/gu,''),word.normalize('NFD').replace(/\p{M}/gu,''),word);
 }
});
test('v4 applies inline Filipino IPA and never sends unsupported SSML or source speed',async()=>{
 const requests=[];const service=createFilipinoSpeech({reviewedRegistry:{entries:{}},apiKey:'qa',voiceId:'voice',fetchImpl:async(url,options)=>{requests.push({url,payload:JSON.parse(options.body)});return {ok:true,json:async()=>({audio_base64:'bXAz'})};}});
 await service.speak('Mga');const {payload}=requests[0];assert.equal(payload.model_id,'eleven_v4');assert.equal(payload.language_code,'fil');assert.equal(payload.text,'/maˈŋa/');assert.ok(payload.pronunciation_dictionary_locators[0].version_id);assert.equal(payload.voice_settings.speed,undefined);assert.doesNotMatch(payload.text,/<phoneme|<speak|Speak in Filipino/);
});
test('coalesces identical generation and reuses source audio at different reading speeds',async()=>{
 let calls=0,finish;const service=createFilipinoSpeech({reviewedRegistry:{entries:{}},apiKey:'qa',voiceId:'voice',fetchImpl:()=>{calls++;return new Promise(resolve=>finish=resolve);}});
 const first=service.speak('Bata',{mode:'normal'}),second=service.speak('bata',{mode:'slow'});
 assert.equal(calls,1);finish({ok:true,json:async()=>({audio_base64:'bXAz'})});const [a,b]=await Promise.all([first,second]);assert.equal(a.speakingRate,1);assert.equal(b.cached,true);
 await service.speak('Bata',{mode:'normal'});assert.equal(calls,1);
 const p=service.prepare('Bata'),other=createFilipinoSpeech({voiceId:'other'});assert.notEqual(service.keyFor(p),other.keyFor(p));
});
test('unapproved phonics candidates never become a synthesized English name or a cached success',async()=>{
 let calls=0;const service=createFilipinoSpeech({reviewedRegistry:{entries:{}},apiKey:'qa',voiceId:'voice',fetchImpl:()=>{calls++;throw Error('Must not generate an unreviewed stop consonant');}});
 await assert.rejects(service.speak('F'),e=>e.status===503);assert.equal(calls,0);
});
test('listener-approved Abakada sounds use verified assets for both letter cases without provider requests',async()=>{
 let calls=0;const service=createFilipinoSpeech({fetchImpl:()=>{calls++;throw Error('Unexpected provider request');}});
 for(const letter of ['A','E','I','O','U','B','K','D','G','H','L','M','N','NG','P','R','S','T','W','Y']){
  const upper=await service.speak(letter),lower=await service.speak(letter.toLowerCase());
  assert.ok(Buffer.from(upper.audioContent,'base64').length>100);assert.equal(upper.audioContent,lower.audioContent);assert.equal(lower.cached,true);
 }
 assert.equal(calls,0);
});
test('reviewed syllables and words return the exact approved recording without generating extra narration',async()=>{
 const manifest=require('../assets/pronunciation/reviewed/manifest.json');let calls=0;
 const service=createFilipinoSpeech({fetchImpl:()=>{calls++;throw Error('Unexpected request');}});
 for(const text of ['BA','BE','BI','BO','BU','KA','KE','KI','KO','KU','Bata','Mga']){
  const result=await service.speak(text),entry=manifest.entries[text.toLowerCase()];
  assert.equal(result.audioContent,fs.readFileSync(path.join(__dirname,'../assets/pronunciation/reviewed',entry.file)).toString('base64'));
 }
 const karaoke=await service.speak('BA',{mode:'syllable',syllables:['BA']});
 assert.equal(karaoke.audioContent,fs.readFileSync(path.join(__dirname,'../assets/pronunciation/reviewed',manifest.entries.ba.file)).toString('base64'));
 assert.deepEqual(karaoke.timepoints,[{markName:'s0',timeSeconds:0}]);
 assert.equal(calls,0);
});
test('dictionary rejection is not retried as uncontrolled plain text',async()=>{
 let calls=0;const service=createFilipinoSpeech({reviewedRegistry:{entries:{}},apiKey:'qa',voiceId:'voice',fetchImpl:async()=>{calls++;return {ok:false,status:422,json:async()=>({detail:{status:'invalid_dictionary'}})};}});
 await assert.rejects(service.speak('Bata'),e=>e.status===502);assert.equal(calls,1);
});
test('karaoke timestamps are mapped from the processed provider text and invalid alignment is rejected',async()=>{
 const service=createFilipinoSpeech({reviewedRegistry:{entries:{}},apiKey:'qa',voiceId:'voice',fetchImpl:async(_url,options)=>{const {text}=JSON.parse(options.body);return {ok:true,json:async()=>({audio_base64:'bXAz',alignment:{characters:[...text],character_start_times_seconds:[...text].map((_,i)=>i*.02)}})};}});
 const result=await service.speak('ba ta',{mode:'syllable',syllables:['ba','ta']});assert.equal(result.timepoints.length,2);assert.ok(result.timepoints[1].timeSeconds>0);
 const broken=createFilipinoSpeech({reviewedRegistry:{entries:{}},apiKey:'qa',voiceId:'voice',fetchImpl:async()=>({ok:true,json:async()=>({audio_base64:'bXAz'})})});
 await assert.rejects(broken.speak('ba ta',{mode:'syllable',syllables:['ba','ta']}),e=>e.status===502);
});
