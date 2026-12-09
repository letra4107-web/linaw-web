import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './helpers/load-ts.mjs';
const { tagalogError, validationErrorField } = loadTs('src/lib/validationMessages.ts');

test('authentication errors identify the mistake with short Tagalog messages', () => {
  const cases = [
    ['INVALID_EMAIL','Hindi wastong email.','email'],
    ['wrong_password','Mali ang password.','password'],
    ['CURRENT_PASSWORD_INVALID','Mali ang kasalukuyang password.','password'],
    ['USER_NOT_FOUND','Hindi mahanap ang account.','email'],
    ['REQUIRED_FIELD','Kailangang punan ang patlang na ito.',undefined],
    ['PASSWORD_MISMATCH','Hindi magkatugma ang mga password.','confirmPassword'],
    ['OTP_INVALID','Mali ang verification code.','code'],
    ['OTP_EXPIRED','Nag-expire na ang verification code. Humiling ng bagong code.','code'],
    ['OTP_USED','Nagamit na ang verification code. Humiling ng bagong code.','code'],
    ['OTP_ATTEMPTS_EXCEEDED','Naubos na ang pagsubok sa code. Humiling ng bagong code.','code'],
  ];
  for (const [code,message,field] of cases) {
    for (const error of [{code,message:'Provider detail'},{status:400,data:{code,message:'Provider detail'}}]) {
      assert.equal(tagalogError(error),message,code);
      assert.equal(validationErrorField(error),field,code);
      assert.equal(tagalogError(new Error(message)),message,`repeat ${code}`);
    }
  }
});
test('ambiguous credentials and resource 404 do not become a false password or account error', () => {
  for (const code of ['invalid_credentials','auth/invalid-credential']) {
    assert.equal(tagalogError({code,status:400}),'Hindi makapag-login. Suriin ang email at password.');
    assert.equal(validationErrorField({code}),undefined);
  }
  assert.equal(tagalogError({status:404,message:'Lesson not found'},'Hindi mahanap ang aralin.'),'Hindi mahanap ang aralin.');
  assert.equal(tagalogError({code:'otp_expired',message:'Token has expired or is invalid'}),'Hindi na magamit ang verification code. Suriin ang code o humiling ng bago.');
});
test('legacy copy is consistent and provider diagnostics stay hidden', () => {
  assert.equal(tagalogError('Hindi magkapareho ang password.'),'Hindi magkatugma ang mga password.');
  assert.equal(tagalogError('Student already exists'),'Naka-enroll na ang mag-aaral na ito.');
  assert.equal(tagalogError('Ilagay ang wastong email address.'),'Hindi wastong email.');
  for (const error of ['May not access relation private_users','Hindi SQLSTATE private diagnostic']) assert.equal(tagalogError(error),tagalogError(null));
  assert.equal(tagalogError({status:503,message:'Invalid OTP database detail'}),'Hindi magamit ang serbisyo ngayon. Subukan muli mamaya.');
  assert.match(tagalogError(new TypeError('Network request failed')),/Suriin ang internet/);
});
