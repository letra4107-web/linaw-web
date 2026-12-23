const { compareReading } = require('../lib/readingAccuracy');
const { readingGuidance } = require('../lib/readingGuidance');
const { isUuid } = require('../lib/validation');
const fail = (status,message) => Object.assign(new Error(message),{status});
const LEVELS = ['Beginner','Intermediate','Advanced'];
function validateActivity(body) {
 if(!body || !isUuid(body.id) || !isUuid(body.sectionId) || typeof body.title!=='string' || !body.title.trim() || body.title.trim().length>120 || !LEVELS.includes(body.level) || !['word','phrase','sentence'].includes(body.type) || !['practice','homework'].includes(body.delivery)) throw fail(400,'Kumpletuhin ang pamagat, klase, antas, at uri ng gawain.');
 if(body.dueAt!=null && (body.delivery!=='homework' || typeof body.dueAt!=='string' || !Number.isFinite(Date.parse(body.dueAt)))) throw fail(400,'Ilagay ang wastong takdang araw.');
 if(!Array.isArray(body.items) || body.items.length<1 || body.items.length>30) throw fail(400,'Maglagay ng 1 hanggang 30 babasahin.');
 const items=body.items.map(item=>{
  if(typeof item?.text!=='string' || !item.text.trim() || item.text.trim().length>500 || !/\p{L}/u.test(item.text) || (/[<>]/u.test(item.text) || Array.from(item.text).some(char=>char.charCodeAt(0)<9))) throw fail(400,'Maglagay ng wastong tekstong Tagalog, hanggang 500 karakter bawat babasahin.');
  const text=item.text.normalize('NFC').trim().replace(/\s+/gu,' ');
  const count=(text.match(/[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)*/gu)||[]).length;
  if(body.type==='word' && count!==1)throw fail(400,'Isang salita lamang ang ilagay sa bawat babasahin para sa uri na Salita.');
  if(typeof item.meaning!=='string' || item.meaning.length>300)throw fail(400,'Hanggang 300 karakter ang kahulugan.');
  const correctCompliment=item.correctCompliment??'',incorrectCompliment=item.incorrectCompliment??'';
  if(typeof correctCompliment!=='string'||correctCompliment.length>240||typeof incorrectCompliment!=='string'||incorrectCompliment.length>240)throw fail(400,'Hanggang 240 karakter ang bawat mensahe ng feedback.');
  return {text,meaning:item.meaning.trim(),correctCompliment:correctCompliment.trim(),incorrectCompliment:incorrectCompliment.trim()};
 });
 return {id:body.id,sectionId:body.sectionId,title:body.title.trim(),level:body.level,type:body.type,delivery:body.delivery,dueAt:body.dueAt || null,items};
}
function evaluateActivityItem(activity,index,transcript) {
 if(!Number.isInteger(index) || index<0 || index>=activity.items.length || typeof transcript!=='string' || !transcript.trim() || transcript.length>2000)throw fail(400,'Ilagay ang wastong babasahin at kinilalang sagot.');
 const text=activity.items[index].text;
 const result=compareReading(text,transcript);
 const guides=readingGuidance(text,result);
 return {...result,guides,stressAssessed:false};
}
module.exports={validateActivity,evaluateActivityItem,fail};
