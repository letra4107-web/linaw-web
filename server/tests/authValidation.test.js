const test = require('node:test');
const assert = require('node:assert/strict');
const { otpRejection } = require('../lib/authValidation');
test('an ambiguous Auth rejection does not falsely identify a fresh code as expired', () => {
  for (const message of ['Token has expired or is invalid', 'Email link is invalid or has expired']) {
    const result = otpRejection({code:'otp_expired',status:403,message});
    assert.equal(result.body.code,'OTP_NOT_ACCEPTED');
    assert.equal(result.body.field,'code');
    assert.equal(result.status,400);
  }
});
test('known expiry, throttling, and service outages have different responses', () => {
  assert.equal(otpRejection({code:'otp_expired',status:403,message:'Token has expired'}).body.code,'OTP_EXPIRED');
  assert.equal(otpRejection({code:'over_request_rate_limit',status:429}).status,429);
  const result = otpRejection({code:'unexpected_failure',status:500,message:'Database secret diagnostic'});
  assert.equal(result.status,503);
  assert.equal(result.body.code,'VERIFICATION_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(result.body),/Database|secret/);
});
