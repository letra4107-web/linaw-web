import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const helper=loadTs('src/lib/progressReward.ts');
const input={contentId:'canonical-content',source:'practice',transcript:'bata'};
const receipt=(status='not_applicable',replayed=false)=>({success:true,progress:{xp:175,total_attempts:2},result:{attempt_id:'attempt-2',accuracy:90,correct:true},xpAwarded:status==='awarded'?50:0,replayed,newlyPersistedAchievementIds:[],baseReward:{rewardType:'content_practice',contentId:input.contentId,status,xpAwarded:status==='awarded'?50:0}});
function harness(responses){
 const calls=[],rows=new Map();let user='account-a';
 const storage={getItem:k=>rows.get(k)||null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k)};
 const service=loadTs('src/lib/progressEvents.ts',{'./progressReward':helper,'./supabaseClient':{supabase:{auth:{getSession:async()=>({data:{session:{user:{id:user}}}})}}},'./api':{api:async(url,options)=>{calls.push({url,options});const next=responses.shift();if(next instanceof Error)throw next;return typeof next==='function'?next():next;}}},{localStorage:storage,sessionStorage:storage});
 return {...service,calls,rows,setUser:value=>{user=value;}};
}
const ticket=id=>({eventId:id,expiresAt:'2030-01-01T00:00:00Z'});
test('OPTION1-W01 web first completion accepts its existing zero base-XP policy',async()=>{const h=harness([ticket('event-a'),receipt()]);const r=await h.recordVerifiedAnswer(input);assert.equal(r.xpAwarded,0);assert.equal(r.baseReward.status,'not_applicable');assert.equal(h.calls[0].options.body.contentId,input.contentId);assert(!Object.hasOwn(h.calls[1].options.body,'xp'));});
test('OPTION1-W02 repeated identical speech records a new event after confirmation',async()=>{const h=harness([ticket('event-a'),receipt(),ticket('event-b'),receipt('already_rewarded')]);await h.recordVerifiedAnswer(input);const r=await h.recordVerifiedAnswer(input);assert.equal(r.replayed,false);assert.equal(r.xpAwarded,0);assert.deepEqual(h.calls.map(c=>c.url),['/student/progress/events/start','/student/progress/events/event-a','/student/progress/events/start','/student/progress/events/event-b']);});
test('OPTION1-W03 timeout retry retains the same logical attempt and receives no duplicate payment',async()=>{const h=harness([ticket('event-a'),new Error('timeout'),receipt('already_rewarded',true)]);await assert.rejects(h.recordVerifiedAnswer(input),/timeout/);const r=await h.recordVerifiedAnswer(input);assert.equal(r.replayed,true);assert.equal(r.xpAwarded,0);assert.deepEqual(h.calls.map(c=>c.url),['/student/progress/events/start','/student/progress/events/event-a','/student/progress/events/event-a']);});
test('OPTION1-W04 simultaneous identical requests coalesce',async()=>{const h=harness([ticket('event-a'),receipt()]);await Promise.all([h.recordVerifiedAnswer(input),h.recordVerifiedAnswer(input)]);assert.equal(h.calls.length,2);});
test('OPTION1-W05 changed speech cannot receive the in-flight answer of a different attempt',async()=>{let finish;const wait=new Promise(resolve=>{finish=resolve;});const h=harness([()=>wait,receipt()]);const active=h.recordVerifiedAnswer(input);await Promise.resolve();await assert.rejects(h.recordVerifiedAnswer({...input,transcript:'different'}),error=>error.status===409&&error.pendingTranscript==='bata');finish(ticket('event-a'));await active;assert.equal(h.calls.length,2);});
test('OPTION1-W06 historical-review response retains authoritative XP',async()=>{const h=harness([ticket('event-a'),receipt('legacy_review_required')]);const r=await h.recordVerifiedAnswer(input);assert.equal(r.progress.xp,175);assert.match(helper.practiceRewardMessage(r),/suriin ang dating XP/);});
test('OPTION1-W07 inconsistent duplicate-payment receipts stay pending',async()=>{const h=harness([ticket('event-a'),receipt('awarded',true)]);await assert.rejects(h.recordVerifiedAnswer(input),/Hindi pa nakumpirma/);assert.equal(h.rows.size,1);});
test('OPTION1-W08 canonical content mismatch cannot be accepted as confirmed progress',async()=>{const result=receipt();result.baseReward.contentId='other';const h=harness([ticket('event-a'),result]);await assert.rejects(h.recordVerifiedAnswer(input),/Hindi pa nakumpirma/);assert.equal(h.rows.size,1);});
test('OPTION1-W09 missing dependency preserves the original ticket for retry',async()=>{const h=harness([ticket('event-a'),Object.assign(new Error('unavailable'),{status:503}),receipt()]);await assert.rejects(h.recordVerifiedAnswer(input),{status:503});await h.recordVerifiedAnswer(input);assert.equal(h.calls.filter(c=>c.url.endsWith('/start')).length,1);});
test('OPTION1-W10 account changes cannot submit another account pending ticket',async()=>{const h=harness([ticket('event-a'),new Error('offline'),ticket('event-b'),receipt()]);await assert.rejects(h.recordVerifiedAnswer(input));h.setUser('account-b');await h.recordVerifiedAnswer(input);assert.equal(h.calls.at(-1).url,'/student/progress/events/event-b');});
test('OPTION1-W11 first, repeat and retry feedback distinguish reward outcomes',()=>{assert.match(helper.practiceRewardMessage(receipt('awarded')),/\+50 XP/);assert.match(helper.practiceRewardMessage(receipt('already_rewarded')),/bagong pagsubok/);assert.match(helper.practiceRewardMessage(receipt('already_rewarded',true)),/Walang dobleng XP o pagsubok/);});
test('OPTION1-W12 bound assessment IDs accompany the answer without client success flags',async()=>{const h=harness([ticket('event-a'),receipt()]);await h.recordVerifiedAnswer({...input,source:'assessment',assessmentAttemptId:'assessment-run',assessmentItemId:'configured-question'});const body=h.calls[0].options.body;assert.equal(body.assessmentAttemptId,'assessment-run');assert.equal(body.assessmentItemId,'configured-question');assert(!Object.hasOwn(body,'accuracy'));assert(!Object.hasOwn(body,'completed'));});

test('a changed answer from a stale assessment tab restores the exact recorded request',async()=>{
 const assessment={...input,source:'assessment',assessmentAttemptId:'assessment-run',assessmentItemId:'configured-question'};
 const progress={attempt_id:'assessment-run',answers:[{event_id:'event-a',content_id:input.contentId,assessment_item_id:'configured-question',content_attempt_id:'attempt-2',transcript:'unang sagot',durationSeconds:7}]};
 const h=harness([ticket('event-a'),Object.assign(new Error('Changed replay'),{status:409}),progress,receipt('not_applicable',true)]);
 const result=await h.recordVerifiedAnswer(assessment);
 assert.equal(result.recordedTranscript,'unang sagot');assert.equal(result.replayed,true);assert.equal(result.xpAwarded,0);
 assert.equal(h.calls.at(-1).options.body.transcript,'unang sagot');assert.equal(h.calls.at(-1).options.body.durationSeconds,7);
 assert.equal(h.calls.filter(call=>call.url.endsWith('/start')).length,1);assert.equal(h.rows.size,0);
});
test('an unresolved or foreign assessment conflict keeps its original ticket pending',async()=>{
 const error=Object.assign(new Error('Changed progress'),{status:409});
 const h=harness([ticket('event-a'),error,{attempt_id:'another-assessment',answers:[]}]);
 await assert.rejects(h.recordVerifiedAnswer({...input,source:'assessment',assessmentAttemptId:'assessment-run',assessmentItemId:'question'}),{status:409});
 assert.equal(h.calls.length,3);assert.equal(h.rows.size,1);
});
test('practice conflicts never substitute an assessment receipt or retry a different answer',async()=>{
 const h=harness([ticket('event-a'),Object.assign(new Error('Conflict'),{status:409})]);
 await assert.rejects(h.recordVerifiedAnswer(input),{status:409});assert.equal(h.calls.length,2);assert.equal(h.rows.size,1);
});

test('an unconfirmed assessment draft from the old page can change before confirmation',async()=>{
 const assessment={...input,source:'assessment',assessmentAttemptId:'assessment-run',assessmentItemId:'question'};
 const h=harness([ticket('event-a'),new Error('offline'),{attempt_id:'assessment-run',answers:[]},receipt()]);
 await assert.rejects(h.recordVerifiedAnswer(assessment),/offline/);
 const result=await h.recordVerifiedAnswer({...assessment,transcript:'bagong pili'});
 assert.equal(result.recordedTranscript,'bagong pili');assert.equal(h.calls.at(-1).options.body.transcript,'bagong pili');
 assert.equal(h.calls.filter(call=>call.url.endsWith('/start')).length,1);assert.equal(h.rows.size,0);
});

test('a changed queued choice never overwrites a confirmed assessment receipt',async()=>{
 const assessment={...input,source:'assessment',assessmentAttemptId:'assessment-run',assessmentItemId:'question'};
 const recorded={event_id:'event-a',content_id:input.contentId,assessment_item_id:'question',content_attempt_id:'attempt-2',transcript:input.transcript,durationSeconds:5};
 const h=harness([ticket('event-a'),new Error('timeout'),{attempt_id:'assessment-run',answers:[recorded]},receipt('not_applicable',true)]);
 await assert.rejects(h.recordVerifiedAnswer(assessment));
 const result=await h.recordVerifiedAnswer({...assessment,transcript:'bagong pili'});
 assert.equal(result.recordedTranscript,input.transcript);assert.equal(result.xpAwarded,0);assert.equal(h.calls.at(-1).options.body.durationSeconds,5);
});
