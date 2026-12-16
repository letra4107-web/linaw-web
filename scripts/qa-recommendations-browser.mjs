import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {build} from 'vite';
import {chromium} from './qa-tools/node_modules/playwright/index.mjs';
import {createRoleModel,apiFixture,ids} from '../testing-audit/fixtures/roleModel.mjs';
const require=createRequire(import.meta.url);
const {evaluateActivityItem}=require('../server/services/teacherReading');
process.env.VITE_SUPABASE_URL='http://127.0.0.1:9';process.env.VITE_SUPABASE_ANON_KEY='isolated-browser-anon';process.env.VITE_API_URL='/api';
const directory=path.resolve('output/recommendations/browser-build'),evidence=path.resolve('output/recommendations');
fs.mkdirSync(evidence,{recursive:true});
if(!process.argv.includes('--reuse-build'))await build({logLevel:'error',build:{outDir:directory,emptyOutDir:false},plugins:[{
 name:'isolated-recommendation-checks',enforce:'pre',
 resolveId(id,importer){if(importer&&id.startsWith('.')&&path.resolve(path.dirname(importer),id).replace(/\.ts$/,'')===path.resolve('src/lib/supabaseClient'))return path.resolve('testing-audit/fixtures/browserSupabase.mjs');},
 transform(code,id){if(id.replaceAll('\\','/').endsWith('/testing-audit/fixtures/browserSupabase.mjs'))return code.replace('globalThis.__LINAW_QA_MODEL__ = model;',`globalThis.__LINAW_QA_MODEL__ = model;
  model.tables.class_sections=[{id:'${ids.section}',name:'Section A',grade_level:1,adviser_id:'${ids.teacher}',section_students:[{student_id:'${ids.child}'}]}];
  if(globalThis.__QA_PENDING__) Object.assign(model.tables.users.find(u=>u.id==='${ids.teacher}'),{account_status:'pending',must_change_password:true});
 `)+ '\nexport const verifyAccountPassword=async()=>true;';}
}]});
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.wav':'audio/wav','.mp3':'audio/mpeg'};
const server=createServer((req,res)=>{let file=path.resolve(directory,'.'+decodeURIComponent(new URL(req.url,'http://local').pathname));if(!file.startsWith(directory+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory())file=path.join(directory,'index.html');res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
let browser;const results=[],activities=[],attempts=[];
async function session(role,width=1440,pending=false){
 const model=createRoleModel(role),errors=[],context=await browser.newContext({viewport:{width,height:1000}});
 await context.addInitScript(({role,pending})=>{
  globalThis.__LINAW_QA_ROLE__=role;globalThis.__QA_PENDING__=pending;
  // The fixture simulates recognition callbacks. Actual scoring is exercised
  // against the saved activity, and SQL is verified separately.
  globalThis.SpeechRecognition=class {
   start(){setTimeout(()=>{this.onresult?.({results:[Object.assign([{transcript:'bukas pinto',confidence:1}],{isFinal:true})]});this.onend?.();},80);}
   stop(){this.onend?.();} abort(){}
  };
 },{role,pending});
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());if(url.origin!==base)return route.abort();
  if(!url.pathname.startsWith('/api/'))return route.continue();
  const body=request.postDataJSON()||{},endpoint=url.pathname.replace(/^\/api/,'');
  let data,status=200;
  if(endpoint==='/reading-assistant-settings')data={settings:{feedbackAutoPlay:false}};
  else if(endpoint==='/auth/events')data={success:true};
  else if(endpoint==='/reading-activities/teacher'&&request.method()==='GET')data={sections:[{id:ids.section,name:'Section A',grade_level:1}],activities};
  else if(endpoint==='/reading-activities/teacher'&&request.method()==='POST'){
   assert.equal(body.sectionId,ids.section);assert.equal(body.type,'sentence');
   const activity={...body,teacher_id:ids.teacher,section_id:body.sectionId,activity_type:body.type,due_at:body.dueAt,created_at:new Date().toISOString(),section_name:'Section A'};activities.unshift(activity);data={activity};
  } else if(endpoint==='/reading-activities/student')data={activities,attempts};
  else if(/^\/reading-activities\/student\/[^/]+\/attempt$/.test(endpoint)){
   const activity=activities.find(a=>a.id===endpoint.split('/')[3]),feedback=evaluateActivityItem(activity,body.itemIndex,body.transcript),attempt={id:body.attemptId,activity_id:activity.id,student_id:ids.child,item_index:body.itemIndex,transcript:body.transcript,accuracy:feedback.accuracy,correct:feedback.correct,created_at:new Date().toISOString()};attempts.push(attempt);data={attempt,feedback};
  } else if(/^\/reading-activities\/teacher\/[^/]+\/results$/.test(endpoint))data={activity:activities.find(a=>a.id===endpoint.split('/')[3]),students:[{id:ids.child,name:'Ana',attempts}]};
  else if(endpoint==='/admin/sections')data={sections:[{id:ids.section,name:'Section A',grade_level:1,adviser_id:ids.teacher,capacity:30,studentCount:1}],teachers:[{id:ids.teacher,name:'QA teacher',email:'teacher@example.invalid',gradeLevels:[1]}]};
  else if(endpoint==='/parent/enrollment-sections')data={sections:[{id:ids.section,name:'Section A',grade_level:1}]};
  else if(endpoint==='/student/lessons')data={lessons:[]};
  else if(endpoint==='/tts'){status=503;data={error:'Walang audio provider sa isolated browser test.'};}
  else if(endpoint==='/auth/teacher-onboarding/password'){assert.equal(body.password,'NewPassword9');data={success:true,loginRequired:true};}
  else {const response=apiFixture(model,url.pathname+url.search,request.method(),body);data=response.data;status=response.status||200;}
  return route.fulfill({status,contentType:'application/json',headers:{'X-API-Compatibility-Version':'3'},body:JSON.stringify(data)});
 });
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));return {context,page,errors};
}
async function choose(page,label,value){const input=page.getByRole('combobox',{name:label,exact:true});await input.click();await input.fill(value);await page.getByRole('option',{name:value,exact:true}).click();}
async function fits(page){
 await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(80);
 const overflow=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,elements:[...document.querySelectorAll('body *')].filter(element=>element.getBoundingClientRect().right>innerWidth+1).slice(0,12).map(element=>({tag:element.tagName,class:element.className,right:element.getBoundingClientRect().right}))}));
 if(overflow.scroll>overflow.width+1){await page.screenshot({path:path.join(evidence,'overflow.png'),fullPage:true});console.log(JSON.stringify(overflow));}
 assert.ok(overflow.scroll<=overflow.width+1,'page must fit viewport');
}
try {
 browser=await chromium.launch({headless:true,channel:'chromium'});
 const teacher=await session('teacher');await teacher.page.goto(base+'/teacher/lessons?tab=reading');await teacher.page.getByRole('heading',{name:'Gumawa ng Gawain sa Pagbasa'}).waitFor();
 await teacher.page.getByLabel('Pamagat',{exact:true}).fill('Dagdag na pagbasa');
 await choose(teacher.page,'Klase','Baitang 1 · Section A');await choose(teacher.page,'Uri ng babasahin','Pangungusap');
 await teacher.page.getByLabel('Babasahin 1',{exact:true}).fill('Bukás ang pinto.');
 assert.equal(await teacher.page.locator('.tra-stressed').textContent(),'kás');
 await teacher.page.screenshot({path:path.join(evidence,'teacher-reading-desktop.png'),fullPage:true});
 await teacher.page.getByRole('button',{name:'Ibigay sa klase',exact:true}).click();await teacher.page.getByText('Dagdag na pagbasa',{exact:true}).waitFor();assert.equal(activities.length,1);results.push('teacher creates class-scoped sentence activity with preserved stress');
 await teacher.page.getByLabel('Pamagat',{exact:true}).fill('Takdang pagbasa');
 await teacher.page.getByLabel('Babasahin 1',{exact:true}).fill('Búkas ako aalis.');
 await choose(teacher.page,'Paraan ng pagbibigay','Takdang-Aralin');
 await teacher.page.getByRole('button',{name:'Takdang araw',exact:true}).click();await teacher.page.locator('.ll-calendar-grid button').nth(14).click();await teacher.page.getByRole('button',{name:'Tapos',exact:true}).click();
 await teacher.page.getByRole('button',{name:'Ibigay sa klase',exact:true}).click();await teacher.page.getByText('Takdang pagbasa',{exact:true}).waitFor();assert.ok(activities[0].due_at);results.push('teacher assigns reading homework with custom date picker');
 await teacher.page.getByRole('button',{name:'Mga resulta',exact:true}).first().click();await teacher.page.getByRole('heading',{name:'Ana',exact:true}).waitFor();assert.deepEqual(teacher.errors,[]);await teacher.context.close();
 for(const width of [1440,390]){
  const student=await session('student',width);await student.page.goto(base+'/student/learn');await student.page.getByRole('tab',{name:'Mga Gawain',exact:true}).click();await student.page.getByRole('heading',{name:'Dagdag na pagbasa',exact:true}).waitFor();await fits(student.page);
  await student.page.getByRole('button',{name:/^(Simulan|Ipagpatuloy|Magsanay muli)$/}).click();await student.page.getByRole('button',{name:'Bigkasin',exact:true}).click();await student.page.getByRole('heading',{name:'Balikan ang mga salitang ito',exact:true}).waitFor();
  assert.equal(attempts.at(-1).correct,false);assert.ok(attempts.at(-1).accuracy<100);assert.equal(await student.page.locator('.tra-result-guide').innerText().then(text=>text.includes('ang')),true);
  await student.page.screenshot({path:path.join(evidence,'student-reading-'+width+'.png'),fullPage:true});await fits(student.page);assert.deepEqual(student.errors,[]);results.push('student reading feedback and layout at '+width+'px');await student.context.close();
 }

 {
  const admin=await session('admin');await admin.page.goto(base+'/admin/sections');await admin.page.getByRole('heading',{name:'Create Section',exact:true}).waitFor();
  const adviser=admin.page.getByRole('combobox',{name:/Adviser/});await adviser.click();await adviser.fill('QA teacher');await admin.page.getByRole('option',{name:'QA teacher',exact:true}).click();assert.equal(await adviser.inputValue(),'QA teacher');assert.equal(await admin.page.locator('select').count(),0);await fits(admin.page);await admin.page.screenshot({path:path.join(evidence,'admin-sections.png'),fullPage:true});assert.deepEqual(admin.errors,[]);await admin.context.close();results.push('admin classroom adviser uses searchable dropdown');
 }
 {
  const parent=await session('parent',390);await parent.page.goto(base+'/parent/children?enroll=1');await parent.page.getByRole('heading',{name:'I-enroll ang Anak',exact:true}).waitFor();await parent.page.getByLabel('Buong Pangalan ng Anak').fill('Bagong Mag-aaral');await parent.page.getByRole('button',{name:'Susunod',exact:true}).click();await parent.page.getByRole('combobox',{name:'Seksyon',exact:true}).click();await parent.page.getByRole('option',{name:'Section A',exact:true}).click();assert.equal(await parent.page.getByRole('combobox',{name:'Seksyon',exact:true}).inputValue(),'Section A');await fits(parent.page);await parent.page.screenshot({path:path.join(evidence,'parent-enrollment.png'),fullPage:true});assert.deepEqual(parent.errors,[]);await parent.context.close();results.push('parent enrollment offers the section matching the selected grade');
 }
 {
  const calendar=await session('teacher');await calendar.page.goto(base+'/teacher/schedule');await calendar.page.getByRole('button',{name:'Magdagdag ng Iskedyul',exact:true}).first().click();const dialog=calendar.page.locator('dialog[open]');await dialog.waitFor();await dialog.getByRole('combobox').first().click();await dialog.getByRole('listbox').waitFor();assert.ok(await dialog.getByRole('option').count()>0);await calendar.page.keyboard.press('Escape');assert.equal(await dialog.count(),1);await calendar.page.screenshot({path:path.join(evidence,'teacher-calendar.png'),fullPage:true});assert.equal(await dialog.locator('input[type=date], input[type=time], select').count(),0);assert.deepEqual(calendar.errors,[]);await calendar.context.close();results.push('custom controls work inside the calendar native dialog and Escape closes only the dropdown');
 }

 const mobile=await session('teacher',390);await mobile.page.goto(base+'/teacher/lessons?tab=reading');await mobile.page.getByRole('heading',{name:'Gumawa ng Gawain sa Pagbasa'}).waitFor();await fits(mobile.page);await mobile.page.screenshot({path:path.join(evidence,'teacher-reading-mobile.png'),fullPage:true});await mobile.context.close();results.push('teacher activity form fits 390px');
 const pending=await session('teacher',1280,true);await pending.page.goto(base+'/teacher');await pending.page.getByRole('heading',{name:'Palitan ang pansamantalang password',exact:true}).waitFor();assert.ok(pending.page.url().endsWith('/teacher-first-password'));await pending.page.getByLabel('Bagong password',{exact:true}).fill('NewPassword9');await pending.page.getByLabel('Ulitin ang bagong password',{exact:true}).fill('NewPassword9');await pending.page.getByRole('button',{name:'I-save at mag-login muli'}).click();await pending.page.waitForURL('**/login');assert.deepEqual(pending.errors,[]);await pending.context.close();results.push('pending teacher is redirected and signs out after password rotation');
 fs.writeFileSync(path.join(evidence,'browser-results.json'),JSON.stringify({status:'PASS',checks:results},null,2));console.log(JSON.stringify({status:'PASS',checks:results}));
} finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
