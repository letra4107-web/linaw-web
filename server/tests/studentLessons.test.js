const test=require('node:test');
const assert=require('node:assert/strict');
const {createStudentLessonsService}=require('../services/studentLessons');
function fixture({child={id:'student',grade_level:2},links=[{teacher_id:'assigned'}],errorAt}={}) {
 const rows=[{id:'current',teacher_id:'assigned',grade_level:'2',is_published:true},{id:'draft',teacher_id:'assigned',grade_level:'2',is_published:false},{id:'wrong-grade',teacher_id:'assigned',grade_level:'3',is_published:true},{id:'other-class',teacher_id:'other',grade_level:'2',is_published:true}];
 const calls=[];
 const client={from(table){calls.push(table);const filters=[];const run=single=>{const values=table==='children'?(child?[child]:[]):table==='teacher_student_links'?links:rows.filter(row=>filters.every(f=>f(row)));return {data:single?values[0]||null:values,error:errorAt===table?Error('Database unavailable'):null};};const query={select(){return query;},eq(key,value){filters.push(row=>row[key]===value);return query;},in(key,values){filters.push(row=>values.includes(row[key]));return query;},order(){return query;},maybeSingle:async()=>run(true),then:(yes,no)=>Promise.resolve(run(false)).then(yes,no)};return query;}};
 return {service:createStudentLessonsService(client),calls};
}
test('student library includes only published lessons in the stored grade from assigned classroom teachers',async()=>{assert.deepEqual((await fixture().service.list('auth')).map(row=>row.id),['current']);});
test('direct PDF access applies the same classroom and grade scope',async()=>{const {service}=fixture();assert.equal((await service.find('auth','current')).id,'current');for(const id of ['draft','wrong-grade','other-class'])assert.equal(await service.find('auth',id),null);});
test('missing student, grade or classroom never returns a grade-wide feed',async()=>{await assert.rejects(fixture({child:null}).service.list('auth'),{status:404});for(const options of [{links:[]},{child:{id:'student',grade_level:null}}]){const f=fixture(options);assert.deepEqual(await f.service.list('auth'),[]);assert.equal(await f.service.find('auth','current'),null);assert.ok(!f.calls.includes('lessons'));}});
test('scope lookup and persistence outages propagate as failures',async()=>{for(const errorAt of ['children','teacher_student_links','lessons'])await assert.rejects(fixture({errorAt}).service.list('auth'),/Database unavailable/);});
