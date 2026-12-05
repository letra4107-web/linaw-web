import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {restoreAssessmentProgress}=loadTs('src/lib/assessmentProgress.ts');
const items=Array.from({length:4},(_,index)=>({assessment_item_id:`question-${index}`,content_id:`content-${index}`,answer_options:['A','E','I','O']}));
const saved=index=>({event_id:`event-${index}`,content_id:`content-${index}`,assessment_item_id:`question-${index}`,content_attempt_id:`receipt-${index}`,transcript:'I',durationSeconds:null});
test('reload restores verified answers and resumes at the first unanswered question',()=>{
 const restored=restoreAssessmentProgress(items,[saved(0),saved(1),saved(3)]);
 assert.equal(restored.questionIndex,2);assert.equal(restored.selections['question-0'],'I');
 assert.equal(restored.answers['question-3'].content_attempt_id,'receipt-3');assert.equal(Object.keys(restored.answers).length,3);
});
test('a fully answered attempt can reach final submit after reload',()=>{
 const restored=restoreAssessmentProgress(items,items.map((_,index)=>saved(index)));
 assert.equal(restored.questionIndex,3);assert.equal(Object.keys(restored.answers).length,4);
});
test('receipts for another content or question cannot complete the current question',()=>{
 const restored=restoreAssessmentProgress(items,[{...saved(0),content_id:'foreign'}, {...saved(1),assessment_item_id:'foreign'}]);
 assert.equal(Object.keys(restored.answers).length,0);assert.equal(restored.questionIndex,0);
});
