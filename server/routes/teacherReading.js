const express=require('express');
const {supabaseAdmin}=require('../config/supabase');
const {requireAuth,requireRole}=require('../middleware/auth');
const {userLimiter}=require('../lib/rateLimiters');
const {isUuid}=require('../lib/validation');
const {validateActivity,evaluateActivityItem,fail}=require('../services/teacherReading');
function createTeacherReadingRouter(client=supabaseAdmin,authenticate=[requireAuth,requireRole('teacher','student')]) {
 const router=express.Router();router.use(authenticate);
 const attemptLimiter=userLimiter({windowMs:60000,limit:30});
 async function checked(query){const result=await query;if(result.error)throw result.error;return result.data;}
 async function rows(query){const all=[];for(let i=0;;i+=1000){const page=await checked(query().range(i,i+999));all.push(...page);if(page.length<1000)return all;}}
 async function child(req){const value=await checked(client.from('children').select('id').eq('auth_uid',req.user.id).maybeSingle());if(!value)throw fail(404,'Hindi makita ang mag-aaral.');return value.id;}
 async function sections(req){return checked(client.from('class_sections').select('id,name,grade_level,adviser_id').eq('adviser_id',req.user.id).order('grade_level').order('name'));}
 async function visible(req,id) {
  if(!isUuid(id))throw fail(400,'Hindi wastong gawain.');
  const activity=await checked(client.from('teacher_reading_activities').select('*').eq('id',id).is('archived_at',null).maybeSingle());
  if(!activity)throw fail(404,'Hindi makita ang gawain.');
  const section=await checked(client.from('class_sections').select('id,adviser_id').eq('id',activity.section_id).maybeSingle());
  if(!section || section.adviser_id!==activity.teacher_id)throw fail(404,'Hindi makita ang gawain.');
  if(req.userRole==='teacher') {if(activity.teacher_id!==req.user.id)throw fail(404,'Hindi makita ang gawain.');return {activity};}
  const studentId=await child(req);
  const membership=await checked(client.from('section_students').select('student_id').eq('section_id',activity.section_id).eq('student_id',studentId).maybeSingle());
  if(!membership)throw fail(404,'Hindi makita ang gawain.');
  return {activity,studentId};
 }
 const handle=fn=>async(req,res)=>{try{await fn(req,res);}catch(error){const status=error.status || (error.code==='42501'?403:error.code==='PT409'?409:503);res.status(status).json({error:error.status?error.message:status===409?'Nagbago ang gawain. I-refresh at subukan muli.':'Hindi makumpleto ang gawain ngayon. Subukan muli.'});}};
 const teacher=(req,res,next)=>req.userRole==='teacher'?next():res.status(403).json({error:'Para lamang sa guro ang bahaging ito.'});
 router.get('/teacher',teacher,handle(async(req,res)=>{
  const assigned=await sections(req),ids=assigned.map(s=>s.id);
  const activities=ids.length?await rows(()=>client.from('teacher_reading_activities').select('*').eq('teacher_id',req.user.id).in('section_id',ids).is('archived_at',null).order('created_at',{ascending:false}).order('id')):[];
  res.json({sections:assigned,activities});
 }));
 router.post('/teacher',teacher,handle(async(req,res)=>{
  const body=validateActivity(req.body);
  const data=await checked(client.rpc('save_teacher_reading_activity',{p_teacher:req.user.id,p_activity:body.id,p_section:body.sectionId,p_title:body.title,p_level:body.level,p_type:body.type,p_delivery:body.delivery,p_due:body.dueAt,p_items:body.items}));
  res.status(201).json({activity:data});
 }));
 router.post('/teacher/:id/archive',teacher,handle(async(req,res)=>{
  const {activity}=await visible(req,req.params.id);
  await checked(client.from('teacher_reading_activities').update({archived_at:new Date().toISOString()}).eq('id',activity.id).eq('teacher_id',req.user.id));
  res.json({success:true});
 }));
 router.get('/teacher/:id/results',teacher,handle(async(req,res)=>{
  const {activity}=await visible(req,req.params.id);
  const members=await rows(()=>client.from('section_students').select('student_id,children(id,name)').eq('section_id',activity.section_id).order('student_id'));
  const attempts=members.length?await rows(()=>client.from('teacher_reading_attempts').select('id,student_id,item_index,transcript,accuracy,correct,created_at').eq('activity_id',activity.id).in('student_id',members.map(m=>m.student_id)).order('created_at',{ascending:false}).order('id')):[];
  res.json({activity,students:members.map(m=>({id:m.student_id,name:m.children?.name || 'Mag-aaral',attempts:attempts.filter(a=>a.student_id===m.student_id)}))});
 }));
 router.get('/student',handle(async(req,res)=>{
  if(req.userRole!=='student')throw fail(403,'Para lamang sa mag-aaral.');
  const id=await child(req);
  const memberships=await checked(client.from('section_students').select('section_id').eq('student_id',id));
  if(!memberships.length)return res.json({activities:[],attempts:[]});
  const classroom=await checked(client.from('class_sections').select('id,name,adviser_id').in('id',memberships.map(m=>m.section_id)));
  const activities=await rows(()=>client.from('teacher_reading_activities').select('*').in('section_id',memberships.map(m=>m.section_id)).is('archived_at',null).order('created_at',{ascending:false}).order('id'));
  const visibleActivities=activities.filter(a=>classroom.some(s=>s.id===a.section_id&&s.adviser_id===a.teacher_id)).map(a=>({...a,section_name:classroom.find(s=>s.id===a.section_id)?.name}));
  const ids=visibleActivities.map(a=>a.id);
  const attempts=ids.length?await rows(()=>client.from('teacher_reading_attempts').select('id,activity_id,item_index,accuracy,correct,created_at').eq('student_id',id).in('activity_id',ids).order('created_at',{ascending:false}).order('id')):[];
  res.json({activities:visibleActivities,attempts});
 }));
 router.post('/student/:id/attempt',attemptLimiter,handle(async(req,res)=>{
  if(req.userRole!=='student')throw fail(403,'Para lamang sa mag-aaral.');
  const {activity,studentId}=await visible(req,req.params.id);
  const {attemptId,itemIndex,transcript}=req.body || {};
  if(!isUuid(attemptId))throw fail(400,'Hindi wastong pagsubok.');
  const score=evaluateActivityItem(activity,itemIndex,transcript);
  const saved=await checked(client.rpc('record_teacher_reading_attempt',{p_id:attemptId,p_activity:activity.id,p_student:studentId,p_index:itemIndex,p_expected:activity.items[itemIndex].text,p_transcript:transcript.trim(),p_accuracy:score.accuracy,p_correct:score.correct}));
  res.json({attempt:saved,feedback:score});
 }));
 return router;
}
module.exports=createTeacherReadingRouter();
module.exports.createTeacherReadingRouter=createTeacherReadingRouter;
