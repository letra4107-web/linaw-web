const test=require('node:test'),assert=require('node:assert/strict');
const {loadAssessmentProgress}=require('../services/assessmentProgress');
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function harness({foreign=false,malformed=false}={}){
 const queries=[];
 const client={from(table){const filters={};queries.push({table,filters});const query={
  select(columns){query.columns=columns;return query;},eq(name,value){filters[name]=value;return query;},
  not(name,operator,value){filters[name]=[operator,value];return query;},
  async maybeSingle(){return {data:foreign?null:{id:id(2),status:'in_progress'},error:null};},
  then(resolve){return Promise.resolve({data:[{id:id(3),content_id:id(4),assessment_item_id:id(5),content_attempt_id:id(6),
   request:malformed?{}:{transcript:'I',durationSeconds:null},accuracy:100,correct_answer_index:1}],error:null}).then(resolve);}
 };return query;}};
 return {client,queries};
}
test('assessment resume returns only this learner’s recorded answer, without grading keys',async()=>{
 const {client,queries}=harness(),result=await loadAssessmentProgress(client,id(1),id(2));
 assert.equal(result.attempt_id,id(2));assert.equal(result.answers[0].transcript,'I');
 assert.equal(result.answers[0].content_attempt_id,id(6));
 assert.equal(queries[0].filters.student_id,id(1));assert.equal(queries[1].filters.student_id,id(1));
 assert.equal(queries[1].filters.assessment_attempt_id,id(2));assert.equal(queries[1].filters.source,'assessment');
 assert.deepEqual(queries[1].filters.response,['is',null]);
 assert(!JSON.stringify(result).includes('accuracy'));assert(!JSON.stringify(result).includes('correct_answer'));
});
test('foreign and invalid assessment attempts cannot read receipts',async()=>{
 const {client,queries}=harness({foreign:true});
 await assert.rejects(loadAssessmentProgress(client,id(1),id(2)),{status:404});assert.equal(queries.length,1);
 await assert.rejects(loadAssessmentProgress(client,id(1),'invalid'),{status:400});
});
test('malformed stored receipt fails closed rather than marking an answer saved',async()=>{
 await assert.rejects(loadAssessmentProgress(harness({malformed:true}).client,id(1),id(2)),{status:503});
});
