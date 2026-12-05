const test=require('node:test');
const assert=require('node:assert/strict');
const {createMessageTypingService}=require('../services/messageTyping');
const teacher='10000000-0000-4000-8000-000000000001',parent='10000000-0000-4000-8000-000000000002',other='10000000-0000-4000-8000-000000000003';
const tab='10000000-0000-4000-8000-000000000004',tab2='10000000-0000-4000-8000-000000000005';
function harness(){let time=1000;const calls=[];const client={from(table){const scope={table};calls.push(scope);return {select(fields){scope.fields=fields;return this;},eq(key,value){scope[key]=value;return this;},async limit(){return {data:scope.teacher_id===teacher&&scope['children.parent_id']===parent?[{id:'link'}]:[],error:null};}};}};return {service:createMessageTypingService(client,()=>time),calls,tick(ms){time+=ms;}};}
const body=(peerId,typing,sequence=1,sessionId=tab)=>({peerId,typing,sequence,sessionId});
test('typing is visible in both directions, without sending a draft',async()=>{const {service,calls}=harness();await service.exchange(parent,'parent',body(teacher,true));assert.equal((await service.exchange(teacher,'teacher',body(parent,true))).typing,true);assert.equal((await service.exchange(parent,'parent',body(teacher,true,2))).typing,true);assert.ok(calls.every(call=>call.table==='teacher_student_links'&&call.teacher_id===teacher&&call['children.parent_id']===parent));});
test('stop, expiration, and multiple browser tabs do not leave stuck typing',async()=>{const {service,tick}=harness();await service.exchange(parent,'parent',body(teacher,true));await service.exchange(parent,'parent',body(teacher,true,1,tab2));await service.exchange(parent,'parent',body(teacher,false,2));assert.equal((await service.exchange(teacher,'teacher',body(parent,false))).typing,true);tick(7001);assert.equal((await service.exchange(teacher,'teacher',body(parent,false,2))).typing,false);});
test('older requests cannot revive typing after stop',async()=>{const {service}=harness();await service.exchange(parent,'parent',body(teacher,false,3));await service.exchange(parent,'parent',body(teacher,true,2));assert.equal((await service.exchange(teacher,'teacher',body(parent,false))).typing,false);});
test('delayed requests remain superseded after the visible indicator expires',async()=>{const {service,tick}=harness();await service.exchange(parent,'parent',body(teacher,false,3));tick(8000);await service.exchange(parent,'parent',body(teacher,true,2));assert.equal((await service.exchange(teacher,'teacher',body(parent,false))).typing,false);});
test('unrelated contacts and malformed payloads cannot publish or inspect typing',async()=>{const {service}=harness();await assert.rejects(service.exchange(parent,'parent',body(other,true)),{status:404});await assert.rejects(service.exchange(other,'teacher',body(parent,true)),{status:404});await assert.rejects(service.exchange(parent,'parent',{...body(teacher,true),typing:'yes'}),{status:400});await assert.rejects(service.exchange(parent,'parent',{...body(teacher,true),sequence:-1}),{status:400});});

test('typing heartbeats skip the persistent audit log while message actions remain audited',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),logged=[];
 const module={exports:{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../middleware/auditTrail.js'),'utf8'),{module,require:()=>({auditActionForRequest:()=> 'MESSAGE.SEND',logAudit:async value=>logged.push(value)}),console});
 for(const originalUrl of ['/api/messages/typing','/api/messages/typing?fresh=1','/api/teacher/messages']){
  let finished;module.exports.auditTrail({originalUrl,path:originalUrl,method:'POST',user:{id:parent},userRole:'parent'},{statusCode:200,on(_event,fn){finished=fn;}},()=>{});finished();
 }
 assert.equal(logged.length,1);assert.equal(logged[0].req.originalUrl,'/api/teacher/messages');
});
