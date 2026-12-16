import fs from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startDisposablePostgres} from './qa-postgres.mjs';
const db=await startDisposablePostgres(),c=db.client;
const ids=Object.fromEntries(['teacher','otherTeacher','pending','student','otherStudent','child','otherChild','section','otherSection','activity'].map(k=>[k,randomUUID()]));
let checks=0;const cases=[];
const check=async(name,fn)=>{await fn();checks++;cases.push(name);console.log('PASS '+name);};
async function authenticated(id,sql,args=[]) {
 await c.query('BEGIN');
 try {await c.query('SET LOCAL ROLE authenticated');await c.query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)",[id]);return await c.query(sql,args);}
 finally {await c.query('ROLLBACK');}
}
try {
 await c.query(`
 CREATE ROLE anon NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE ROLE service_role NOLOGIN BYPASSRLS;
 CREATE SCHEMA storage;CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid());ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;CREATE POLICY storage_broad ON storage.objects FOR ALL TO authenticated USING(true) WITH CHECK(true);INSERT INTO storage.objects DEFAULT VALUES;
 CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claim.role',true),''),current_user::text) $$;
 CREATE TABLE public.users(id uuid PRIMARY KEY REFERENCES auth.users(id),role text,account_status text DEFAULT 'active',is_active boolean DEFAULT true,email_verified boolean DEFAULT true);
 CREATE TABLE public.children(id uuid PRIMARY KEY,name text,grade_level int,parent_id uuid,auth_uid uuid REFERENCES auth.users(id));
 CREATE TABLE public.teacher_profiles(user_id uuid PRIMARY KEY REFERENCES auth.users(id),grade_levels int[]);
 CREATE TABLE public.lessons(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),teacher_id uuid,grade_level text,is_published boolean);
 ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;CREATE POLICY users_self ON public.users FOR ALL TO authenticated USING(id=auth.uid()) WITH CHECK(id=auth.uid());
 ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;CREATE POLICY lessons_broad ON public.lessons FOR SELECT TO authenticated USING(true);
 CREATE FUNCTION public.get_homework_roster() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN RETURN '[]'::jsonb; END $$;
 `);
 for(const id of Object.values(ids))await c.query('INSERT INTO auth.users VALUES($1)',[id]);
 for(const [id,role]of [[ids.teacher,'teacher'],[ids.otherTeacher,'teacher'],[ids.pending,'teacher'],[ids.student,'student'],[ids.otherStudent,'student']])await c.query('INSERT INTO public.users(id,role)VALUES($1,$2)',[id,role]);
 await c.query('INSERT INTO public.children VALUES($1,\'Ana\',1,NULL,$2),($3,\'Ben\',1,NULL,$4)',[ids.child,ids.student,ids.otherChild,ids.otherStudent]);
 await c.query('INSERT INTO public.teacher_profiles VALUES($1,ARRAY[1]),($2,ARRAY[1]),($3,ARRAY[1])',[ids.teacher,ids.otherTeacher,ids.pending]);
 const workspace=fs.readFileSync('migrations/004_teacher_workspace.sql','utf8');
 await c.query(workspace.slice(0,workspace.indexOf('-- pdf_materials  (insert only')));
 for(const file of ['046_sections_and_reading_support_groups.sql','047_atomic_section_assignments.sql','048_section_capacity_snapshot_safety.sql'])await c.query(fs.readFileSync('migrations/'+file,'utf8'));
 await c.query('INSERT INTO public.class_sections(id,name,grade_level,adviser_id)VALUES($1,\'A\',1,$2),($3,\'B\',1,$4)',[ids.section,ids.teacher,ids.otherSection,ids.otherTeacher]);
 await c.query('SELECT public.assign_section_students($1,$2,$3)',[ids.section,[ids.child],ids.teacher]);
 await c.query('SELECT public.assign_section_students($1,$2,$3)',[ids.otherSection,[ids.otherChild],ids.otherTeacher]);
 await c.query('INSERT INTO public.teacher_student_links(teacher_id,student_id)VALUES($1,$2)',[ids.teacher,ids.otherChild]);
 await c.query('GRANT USAGE ON SCHEMA auth,public,storage TO anon,authenticated,service_role;GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO authenticated,service_role');
 await c.query('GRANT ALL ON storage.objects TO authenticated,service_role');
 for(const file of ['075_teacher_recommendations.sql','076_teacher_reading_activities.sql','077_classroom_access_guards.sql'])await c.query(fs.readFileSync('migrations/'+file,'utf8'));
 await check('all three migrations apply on a fresh database',async()=>assert.equal((await c.query("SELECT to_regclass('public.teacher_reading_activities') AS name")).rows[0].name,'teacher_reading_activities'));
 await check('historical grade-wide links are archived and removed while assigned links survive',async()=>{assert.equal((await c.query('SELECT count(*)::int n FROM teacher_student_links WHERE teacher_id=$1',[ids.teacher])).rows[0].n,1);assert.equal((await c.query('SELECT count(*)::int n FROM roster_scope_migration_archive')).rows[0].n,1);});
 await check('a teacher cannot add a learner from another classroom',async()=>{await assert.rejects(authenticated(ids.teacher,'INSERT INTO teacher_student_links(teacher_id,student_id)VALUES($1,$2)',[ids.teacher,ids.otherChild]),error=>error.code==='42501');});
 await c.query("UPDATE public.users SET account_status='pending',must_change_password=true WHERE id=$1",[ids.pending]);
 await check('pending teachers cannot activate themselves through direct database writes',async()=>{await assert.rejects(authenticated(ids.pending,"UPDATE public.users SET account_status='active',must_change_password=false WHERE id=$1",[ids.pending]),error=>error.code==='42501');});
 await check('pending teachers cannot bypass onboarding through SECURITY DEFINER teacher RPCs',async()=>{await assert.rejects(authenticated(ids.pending,'SELECT public.get_homework_roster()'),error=>error.code==='42501');});
 await check('pending teacher cannot bypass onboarding through storage access',async()=>{assert.equal((await authenticated(ids.pending,'SELECT count(*)::int n FROM storage.objects')).rows[0].n,0);await assert.rejects(authenticated(ids.pending,'INSERT INTO storage.objects DEFAULT VALUES'),error=>error.code==='42501');});
 await check('active teachers still reach the protected teacher RPC',async()=>assert.deepEqual((await authenticated(ids.teacher,'SELECT public.get_homework_roster() AS value')).rows[0].value,[]));
 await c.query('INSERT INTO lessons(teacher_id,grade_level,is_published)VALUES($1,\'1\',true),($2,\'1\',true)',[ids.teacher,ids.otherTeacher]);
 await check('same-grade student sees only classroom teacher lessons through direct RLS',async()=>{const result=await authenticated(ids.student,'SELECT teacher_id FROM lessons');assert.deepEqual(result.rows.map(r=>r.teacher_id),[ids.teacher]);});
 await check('teacher cannot browse another teacher lesson through a broad legacy policy',async()=>assert.deepEqual((await authenticated(ids.teacher,'SELECT teacher_id FROM lessons')).rows.map(r=>r.teacher_id),[ids.teacher]));
 const args=[ids.teacher,ids.activity,ids.section,'Mga salita','Beginner','word','homework',null,JSON.stringify([{text:'búkas',meaning:'Susunod na araw'},{text:'bukás',meaning:'Hindi nakasara'}])];
 await check('teacher reading content saves atomically and identical retries create one activity',async()=>{for(let i=0;i<2;i++)await c.query('SELECT save_teacher_reading_activity($1,$2,$3,$4,$5,$6,$7,$8,$9)',args);assert.equal((await c.query('SELECT count(*)::int n FROM teacher_reading_activities')).rows[0].n,1);});
 await check('another teacher cannot publish into the section',async()=>{await assert.rejects(c.query('SELECT save_teacher_reading_activity($1,$2,$3,$4,$5,$6,$7,$8,$9)',[ids.otherTeacher,randomUUID(),...args.slice(2)]),error=>error.code==='42501');});
 await check('authenticated clients cannot directly forge reading attempts or server scores',async()=>{await assert.rejects(authenticated(ids.student,'INSERT INTO teacher_reading_attempts(id,activity_id,student_id,item_index,expected_text,transcript,accuracy,correct)VALUES($1,$2,$3,0,\'búkas\',\'bukas\',100,true)',[randomUUID(),ids.activity,ids.child]),error=>error.code==='42501');});
 const attempt=randomUUID(),attemptArgs=[attempt,ids.activity,ids.child,0,'búkas','bukas',100,true];
 await check('reading attempts are idempotent after a lost acknowledgment',async()=>{for(let i=0;i<2;i++)await c.query('SELECT record_teacher_reading_attempt($1,$2,$3,$4,$5,$6,$7,$8)',attemptArgs);assert.equal((await c.query('SELECT count(*)::int n FROM teacher_reading_attempts')).rows[0].n,1);});
 await check('unassigned students cannot record another class activity',async()=>{await assert.rejects(c.query('SELECT record_teacher_reading_attempt($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),ids.activity,ids.otherChild,...attemptArgs.slice(3)]),error=>error.code==='42501');});
 await check('changed targets and attempt-ID collisions cannot alter an existing receipt',async()=>{await assert.rejects(c.query('SELECT record_teacher_reading_attempt($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),ids.activity,ids.child,0,'forged','bukas',100,true]),error=>error.code==='PT409');await assert.rejects(c.query('SELECT record_teacher_reading_attempt($1,$2,$3,$4,$5,$6,$7,$8)',[attempt,ids.activity,ids.child,1,'bukás','bukas',100,true]),error=>error.code==='PT409');});
 await c.query('DELETE FROM section_students WHERE section_id=$1 AND student_id=$2',[ids.section,ids.child]);
 await check('removing class membership removes the roster link and access to new attempts',async()=>{assert.equal((await c.query('SELECT count(*)::int n FROM teacher_student_links WHERE teacher_id=$1 AND student_id=$2',[ids.teacher,ids.child])).rows[0].n,0);await assert.rejects(c.query('SELECT record_teacher_reading_attempt($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),...attemptArgs.slice(1)]),error=>error.code==='42501');});
 fs.mkdirSync('output/recommendations',{recursive:true});fs.writeFileSync('output/recommendations/database-results.json',JSON.stringify({status:'PASS',checks,cases},null,2));
 console.log(JSON.stringify({status:'PASS',checks}));
} finally {await db.stop();}
