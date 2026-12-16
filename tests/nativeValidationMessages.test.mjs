import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './helpers/load-ts.mjs';
class Input {
  constructor(type,validity) {this.type=type;this.validity=validity;this.validationMessage='';}
  setCustomValidity(message) {this.validationMessage=message;this.validity.customError=!!message;}
  getAttribute(name) {return name==='pattern'?'[0-9]{6}':null;}
}
class Select extends Input {}
class Textarea extends Input {}
class Form {}
const {nativeValidationMessage,installTagalogValidation}=loadTs('src/lib/validationMessages.ts',{}, {HTMLInputElement:Input,HTMLSelectElement:Select,HTMLTextAreaElement:Textarea,HTMLFormElement:Form});
test('native validation across dashboard forms identifies required fields, invalid email, and malformed codes',()=>{
  assert.equal(nativeValidationMessage(new Input('text',{valueMissing:true})),'Kailangang punan ang patlang na ito.');
  assert.equal(nativeValidationMessage(new Input('email',{typeMismatch:true})),'Hindi wastong email.');
  assert.match(nativeValidationMessage(new Input('text',{patternMismatch:true})),/6 na numero/);
  assert.equal(nativeValidationMessage(new Select('select',{valueMissing:true})),'Pumili ng isang opsyon.');
});
test('native errors clear on editing without keeping valid values blocked or erasing app-owned custom errors',()=>{
  const events=new Map(),root={addEventListener:(n,f)=>events.set(n,f),removeEventListener:(n)=>events.delete(n)};
  const uninstall=installTagalogValidation(root),field=new Input('email',{typeMismatch:true});
  events.get('invalid')({target:field});assert.equal(field.validationMessage,'Hindi wastong email.');
  field.validity.typeMismatch=false;events.get('input')({target:field});assert.equal(field.validationMessage,'');
  const custom=new Input('text',{customError:true});custom.validationMessage='Pumili ng wastong guro.';
  events.get('invalid')({target:custom});events.get('input')({target:custom});assert.equal(custom.validationMessage,'Pumili ng wastong guro.');
  uninstall();assert.equal(events.size,0);
});
