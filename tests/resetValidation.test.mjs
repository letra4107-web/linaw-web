import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const messages=loadTs('src/lib/validationMessages.ts');
function harness(values, rejection) {
  const slots=[...values], calls=[], focused=[];let cursor=0;
  const {default:Reset}=loadTs('src/pages/auth/ResetPassword.tsx',{
    react:{useState(initial){const i=cursor++;if(!(i in slots))slots[i]=initial;return[slots[i],v=>slots[i]=v];}},
    'react-router-dom':{Link:'a',useLocation:()=>({}),useNavigate:()=>()=>{}},
    '../../lib/validationMessages':messages,'../../lib/formFeedback':{showFormFeedback(){}},
    '../../lib/api':{api:async(...args)=>{calls.push(args);if(rejection)throw rejection;}},
    '../../components/auth/AuthShell':{AuthShell:'shell',PasswordInput:'password',IconInput:'input',FieldError:'error',PasswordStrengthMeter:'meter',isValidEmail:s=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)},
  },{document:{getElementById:id=>({focus:()=>focused.push(id)})}});
  const find=(node,predicate)=>!node||typeof node!=='object'?undefined:predicate(node)?node:[node.props?.children].flat(Infinity).map(n=>find(n,predicate)).find(Boolean);
  const render=()=>{cursor=0;return Reset();};
  return {slots,calls,focused,render,find,submit:()=>find(render(),n=>n.type==='form').props.onSubmit({preventDefault(){}})};
}
test('reset validation focuses the actual invalid field and never submits invalid inputs',async()=>{
  const good=['parent@example.test','123456','ValidPassword1','ValidPassword1'];
  for(const [index,value,expected] of [[0,'bad','Hindi wastong email.'],[1,'12','Ilagay ang 6 o 8 numerong verification code.'],[2,'','Kailangang punan ang patlang na ito.'],[3,'OtherPassword1','Hindi magkatugma ang mga password.']]) {
    const input=[...good];input[index]=value;const h=harness(input);await h.submit();
    assert.equal(h.slots[4],expected);assert.equal(h.focused.at(-1),['email','code','password','confirmPassword'][index]);assert.equal(h.calls.length,0);
    const control=h.find(h.render(),n=>n.props?.id===['email','code','password','confirmPassword'][index]);
    assert.equal(control.props['aria-describedby'],'reset-error');
  }
});
test('reset retains every entered value after a typed expired-code rejection',async()=>{
  const input=['parent@example.test','12345678','ValidPassword1','ValidPassword1'];
  const h=harness(input,{code:'OTP_EXPIRED',field:'code',status:400});await h.submit();
  assert.deepEqual(h.slots.slice(0,4),input);assert.equal(h.slots[5],'code');assert.equal(h.focused.at(-1),'code');
  assert.equal(h.slots[4],'Nag-expire na ang verification code. Humiling ng bagong code.');
});
