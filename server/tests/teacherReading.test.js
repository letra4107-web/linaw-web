const test=require('node:test');
const assert=require('node:assert/strict');
const {validateActivity,evaluateActivityItem}=require('../services/teacherReading');
const id='11111111-1111-4111-8111-111111111111',section='22222222-2222-4222-8222-222222222222';
const draft=(overrides={})=>({id,sectionId:section,title:'Pagbasa',level:'Beginner',type:'word',delivery:'practice',items:[{text:'búkas',meaning:'Susunod na araw'}],...overrides});
test('teacher activities preserve distinct marked homographs and normalize Unicode without losing stress',()=>{
 const value=validateActivity(draft({items:[{text:'bu\u0301kas',meaning:'Susunod na araw'},{text:'bukás',meaning:'Hindi nakasara'}]}));
 assert.equal(value.items[0].text,'búkas');assert.equal(value.items[1].text,'bukás');assert.notEqual(value.items[0].text,value.items[1].text);
});
test('activities reject missing classroom, invalid levels, unsafe text, too many items and wrong word content',()=>{
 for(const change of [{sectionId:'forged'},{level:'Expert'},{type:'pdf'},{items:[]},{items:Array(31).fill({text:'aso',meaning:''})},{items:[{text:'ang aso',meaning:''}]},{items:[{text:'<script>',meaning:''}]},{items:[{text:'a'.repeat(501),meaning:''}]},{delivery:'practice',dueAt:'2026-12-09T08:00:00Z'}])assert.throws(()=>validateActivity(draft(change)),{status:400});
});
test('phrase and sentence activities accept teacher text within the shared TTS limit',()=>{
 for(const type of ['phrase','sentence'])assert.equal(validateActivity(draft({type,items:[{text:' Bukás   ang pinto. ',meaning:''}]})).items[0].text,'Bukás ang pinto.');
});
test('server compares stored content and gives guides for missed words without claiming acoustic stress detection',()=>{
 const activity={items:[{text:'Bukás ang pinto.'}]};
 const result=evaluateActivityItem(activity,0,'bukas pinto');
 assert.equal(result.correct,false);assert.ok(result.accuracy<100);assert.equal(result.guides[0].word,'ang');assert.deepEqual(result.guides[0].syllables,['ang']);assert.equal(result.stressAssessed,false);
 const matched=evaluateActivityItem(activity,0,'Bukas ang pinto');
 assert.equal(matched.accuracy,100);assert.equal(matched.stressAssessed,false);
});
test('invalid item index or empty recognition cannot create an attempt',()=>{
 for(const [index,transcript]of [[-1,'aso'],[3,'aso'],[0,''],[0,'a'.repeat(2001)]])assert.throws(()=>evaluateActivityItem({items:[{text:'aso'}]},index,transcript),{status:400});
});
