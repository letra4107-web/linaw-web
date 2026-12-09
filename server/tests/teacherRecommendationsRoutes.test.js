const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const express=require('express');
const ids={teacher:'11111111-1111-4111-8111-111111111111',student:'22222222-2222-4222-8222-222222222222',child:'33333333-3333-4333-8333-333333333333',section:'44444444-4444-4444-8444-444444444444',activity:'55555555-5555-4555-8555-555555555555',attempt:'66666666-6666-4666-8666-666666666666'};
function moduleFactory(file,client){const filename=path.resolve(__dirname,'../routes/'+file+'.js'),actual=createRequire(filename),module={exports:{}};vm.runInNewContext(fs.readFileSync(filename,'utf8'),{module,exports:module.exports,console,Date,require(name){if(name==='../config/supabase')return {supabaseAdmin:client};if(name==='../middleware/auth')return {requireAuth:(_req,_res,next)=>next(),requireRole:()=>((_req,_res,next)=>next())};return actual(name);}},{filename});return module.exports;}
async function request(router,url,body){const app=express();app.use(express.json(),router);const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));try{const response=await fetch('http://127.0.0.1:'+server.address().port+url,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,body:await response.json()};}finally{await new Promise(resolve=>server.close(resolve));}}
function onboarding(overrides={}) {
 const account={role:'teacher',account_status:'pending',email_verified:true,must_change_password:true,password_changed_at:null,...overrides};
 const authUser={id:ids.teacher,email_confirmed_at:new Date().toISOString(),last_sign_in_at:new Date(Date.now()-60000).toISOString()};
 const changes=[];
 const client={auth:{admin:{updateUserById:async(id,body)=>{changes.push({id,body});return {data:{},error:null};}}},from(){let update;const q={select(){return q;},eq(){return q;},update(value){update=value;return q;},single:async()=>({data:{...account},error:null}),then(resolve,reject){if(update)Object.assign(account,update);return Promise.resolve({data:null,error:null}).then(resolve,reject);}};return q;}};
 const factory=moduleFactory('teacherOnboarding',client).createTeacherOnboardingRouter;
 return {account,authUser,changes,router:factory(client,(req,_res,next)=>{req.user=authUser;next();})};
}
test('teacher stays pending after required password change and activates only following a new sign-in',async()=>{
 const f=onboarding();let response=await request(f.router,'/password',{password:'NewPassword9'});assert.equal(response.status,200);assert.equal(f.account.account_status,'pending');assert.equal(f.account.must_change_password,false);assert.equal(f.changes.length,1);
 response=await request(f.router,'/activate',{});assert.equal(response.status,403);assert.equal(f.account.account_status,'pending');
 f.authUser.last_sign_in_at=new Date(Date.parse(f.account.password_changed_at)+1000).toISOString();
 response=await request(f.router,'/activate',{});assert.equal(response.status,200);assert.equal(f.account.account_status,'active');
});
test('weak passwords and unverified, disabled, active or nonteacher accounts cannot use onboarding',async()=>{
 for(const override of [{email_verified:false},{account_status:'disabled'},{account_status:'active'},{role:'parent'}]){const f=onboarding(override);assert.equal((await request(f.router,'/password',{password:'NewPassword9'})).status,403);assert.equal(f.changes.length,0);}
 const f=onboarding();assert.equal((await request(f.router,'/password',{password:'weak'})).status,400);assert.equal(f.changes.length,0);
});
test('a forged activate body cannot skip the required password rotation',async()=>{const f=onboarding();assert.equal((await request(f.router,'/activate',{must_change_password:false,account_status:'active'})).status,403);assert.equal(f.account.must_change_password,true);});
function reading({role='student',member=true,teacher=ids.teacher}={}) {
 const calls=[];
 const tables={children:[{id:ids.child,auth_uid:ids.student,name:'Ana'}],class_sections:[{id:ids.section,adviser_id:teacher,name:'A',grade_level:1}],section_students:member?[{section_id:ids.section,student_id:ids.child}]:[],teacher_reading_activities:[{id:ids.activity,teacher_id:ids.teacher,section_id:ids.section,title:'Pagbasa',items:[{text:'Bukás ang pinto.',meaning:''}],archived_at:null}],teacher_reading_attempts:[]};
 const client={from(table){const filters=[];let update;const run=single=>{const rows=(tables[table]||[]).filter(row=>filters.every(fn=>fn(row)));if(update)rows.forEach(row=>Object.assign(row,update));return {data:single?rows[0]||null:rows,error:null};};const q={select(){return q;},eq(key,value){filters.push(row=>row[key]===value);return q;},is(key,value){filters.push(row=>row[key]===value);return q;},in(key,values){filters.push(row=>values.includes(row[key]));return q;},order(){return q;},range(){return q;},update(value){update=value;return q;},maybeSingle:async()=>run(true),then:(resolve,reject)=>Promise.resolve(run(false)).then(resolve,reject)};return q;},rpc:async(name,args)=>{calls.push({name,args});return {data:{id:args.p_id,accuracy:args.p_accuracy,correct:args.p_correct},error:null};}};
 const factory=moduleFactory('teacherReading',client).createTeacherReadingRouter;
 return {calls,router:factory(client,[(req,_res,next)=>{req.user={id:role==='student'?ids.student:ids.teacher};req.userRole=role;next();}])};
}
test('reading route derives the score from saved text and ignores forged target and accuracy',async()=>{
 const f=reading();const response=await request(f.router,'/student/'+ids.activity+'/attempt',{attemptId:ids.attempt,itemIndex:0,transcript:'bukas pinto',accuracy:100,correct:true,expectedText:'bukas pinto'});
 assert.equal(response.status,200);assert.ok(response.body.feedback.accuracy<100);assert.equal(response.body.feedback.correct,false);assert.equal(f.calls[0].args.p_expected,'Bukás ang pinto.');assert.equal(f.calls[0].args.p_correct,false);
});
test('students outside the classroom and obsolete adviser assignments cannot record attempts',async()=>{
 for(const options of [{member:false},{teacher:'other-teacher'}]){const f=reading(options);assert.equal((await request(f.router,'/student/'+ids.activity+'/attempt',{attemptId:ids.attempt,itemIndex:0,transcript:'bukas ang pinto'})).status,404);assert.equal(f.calls.length,0);}
});
test('student cannot open teacher reports, create content or archive an activity',async()=>{
 const f=reading();assert.equal((await request(f.router,'/teacher')).status,403);assert.equal((await request(f.router,'/teacher/'+ids.activity+'/results')).status,403);assert.equal((await request(f.router,'/teacher/'+ids.activity+'/archive',{})).status,403);assert.equal(f.calls.length,0);
});
