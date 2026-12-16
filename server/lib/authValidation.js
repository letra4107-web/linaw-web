/** Preserve the provider's uncertainty: Auth can use otp_expired for wrong codes too. */
function otpRejection(error) {
  if (Number(error?.status) === 429 || /rate_limit/.test(error?.code || '')) {
    return { status: 429, body: { code: 'OTP_COOLDOWN', error: 'Masyadong maraming pagsubok. Maghintay sandali bago subukan muli.' } };
  }
  const message = String(error?.message || '');
  const known = /otp|token|code|verification/i.test(error?.code || '') || /token.*(?:invalid|expired)|invalid.*token/i.test(message);
  if (error && (!known || Number(error.status) >= 500)) {
    return { status: 503, body: { code: 'VERIFICATION_UNAVAILABLE', error: 'Hindi makumpirma ang code ngayon. Subukan muli mamaya.' } };
  }
  if (/expired/i.test(message) && !/invalid/i.test(message)) {
    return { status: 400, body: { code: 'OTP_EXPIRED', field: 'code', error: 'Nag-expire na ang verification code. Humiling ng bagong code.' } };
  }
  return { status: 400, body: { code: 'OTP_NOT_ACCEPTED', field: 'code', error: 'Hindi na magamit ang verification code. Suriin ang code o humiling ng bago.' } };
}
module.exports = { otpRejection };
