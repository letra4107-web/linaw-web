const DEFAULT_ERROR = 'Hindi makumpleto ang kahilingan. Subukan muli.';

type ErrorDetail = { message?: unknown; error?: unknown; code?: unknown; field?: unknown; status?: unknown; data?: unknown };
function errorDetails(error: unknown) {
  const outer: ErrorDetail = error && typeof error === 'object' ? error : {};
  const data: ErrorDetail = outer.data && typeof outer.data === 'object' ? outer.data : outer;
  const nested: ErrorDetail = data.error && typeof data.error === 'object' ? data.error : {};
  const message = String(data.message || nested.message || (typeof data.error === 'string' ? data.error : '') || outer.message || (typeof error === 'string' ? error : '')).trim();
  const code = String(data.code || nested.code || outer.code || '').toLowerCase().replace(/^auth\//, '').replaceAll('-', '_');
  return { message, code, status: Number(outer.status), field: data.field || outer.field };
}

const codedMessages: Record<string, string> = {
  required_field: 'Kailangang punan ang patlang na ito.',
  invalid_email: 'Hindi wastong email.',
  email_address_invalid: 'Hindi wastong email.',
  user_not_found: 'Hindi mahanap ang account.',
  account_not_found: 'Hindi mahanap ang account.',
  wrong_password: 'Mali ang password.',
  invalid_password: 'Mali ang password.',
  current_password_invalid: 'Mali ang kasalukuyang password.',
  password_mismatch: 'Hindi magkatugma ang mga password.',
  otp_invalid: 'Mali ang verification code.',
  invalid_otp: 'Mali ang verification code.',
  invalid_code: 'Mali ang verification code.',
  otp_format: 'Ilagay ang 6 na numerong verification code.',
  otp_session_not_found: 'Walang aktibong verification code. Humiling ng bagong code.',
  otp_used: 'Nagamit na ang verification code. Humiling ng bagong code.',
  otp_attempts_exceeded: 'Naubos na ang pagsubok sa code. Humiling ng bagong code.',
  otp_expired: 'Nag-expire na ang verification code. Humiling ng bagong code.',
  otp_not_accepted: 'Hindi na magamit ang verification code. Suriin ang code o humiling ng bago.',
  otp_disabled: 'Hindi magamit ang pag-verify gamit ang code ngayon. Subukan muli mamaya.',
  mfa_verification_failed: 'Mali ang verification code.',
  student_already_exists: 'Naka-enroll na ang mag-aaral na ito.',
  email_exists: 'May account nang gumagamit ng email na ito.',
  user_already_exists: 'May account nang gumagamit ng email na ito.',
  same_password: 'Gumamit ng bagong password na iba sa kasalukuyan.',
  weak_password: 'Gumamit ng 8 o higit pang karakter, malaking letra, at numero sa password.',
  password_whitespace: 'Hindi maaaring may espasyo ang password.',
  password_too_short: 'Gumamit ng 8 o higit pang karakter sa password.',
  password_too_long: 'Hanggang 128 karakter lamang ang password.',
  password_uppercase: 'Lagyan ng malaking letra ang password.',
  password_number: 'Lagyan ng numero ang password.',
  email_not_confirmed: 'Kumpirmahin muna ang iyong email bago mag-login.',
  user_banned: 'Naka-disable ang account. Makipag-ugnayan sa tagapangasiwa.',
  user_disabled: 'Naka-disable ang account. Makipag-ugnayan sa tagapangasiwa.',
  account_disabled: 'Naka-disable ang account. Makipag-ugnayan sa tagapangasiwa.',
};

/** Attribute a rejection to a field only when the service identifies that field. */
export function validationErrorField(error: unknown): 'email' | 'password' | 'confirmPassword' | 'code' | undefined {
  const { code, field } = errorDetails(error);
  if (field === 'email' || field === 'password' || field === 'confirmPassword' || field === 'code') return field;
  if (/^(invalid_email|email_address_invalid|user_not_found|account_not_found|email_exists|user_already_exists)$/.test(code)) return 'email';
  if (/^(wrong_password|invalid_password|current_password_invalid|weak_password|same_password|password_(whitespace|too_short|too_long|uppercase|number))$/.test(code)) return 'password';
  if (code === 'password_mismatch') return 'confirmPassword';
  if (/^(otp_|invalid_otp|invalid_code|mfa_verification_failed)/.test(code)) return 'code';
}

/** Code-first, repeatable feedback. Never guess a password/account failure from HTTP status alone. */
export function tagalogError(error: unknown, fallback = DEFAULT_ERROR): string {
  const { message, code, status } = errorDetails(error);
  // Auth uses otp_expired for invalid tokens too. Do not turn an ambiguous
  // provider response into a claim that a newly typed code has expired.
  const ambiguousCode = /(?:expired.*(?:or|o).*invalid|invalid.*(?:or|o).*(?:expired|paso)|mali o paso|invalid or expired)/i.test(message);
  if ((code === 'otp_expired' || !code) && ambiguousCode) return codedMessages.otp_not_accepted;
  if (codedMessages[code]) return codedMessages[code];
  if (/^(invalid_credentials|invalid_credential|invalid_login_credentials|invalid_grant)$/.test(code)) return 'Hindi makapag-login. Suriin ang email at password.';
  if (code === 'network_offline') return 'Walang koneksyon sa internet. I-on ang Wi-Fi o mobile data, pagkatapos ay subukan muli.';
  if (/no_speech/.test(code) || /walang.*(?:narinig|boses)/i.test(message)) return 'Walang narinig na malinaw na boses. Lumapit sa mikropono at subukan muli.';
  if (status === 429 || /rate_limit|too_many_requests|otp_cooldown|otp_resend_limit/.test(code)) return 'Masyadong maraming pagsubok. Maghintay sandali bago subukan muli.';
  if (code === 'session_not_found' || /authentication (?:is )?required|not authenticated/i.test(message)) return 'Mag-login muna upang magpatuloy.';
  if (/session_expired|refresh_token|bad_jwt/.test(code)) return 'Nag-expire na ang session. Mag-login muli.';
  if (status >= 500) return 'Hindi magamit ang serbisyo ngayon. Subukan muli mamaya.';
  if (Object.values(codedMessages).includes(message)) return message;
  if (/invalid login credentials|invalid credentials|email or password is incorrect/i.test(message)) return 'Hindi makapag-login. Suriin ang email at password.';
  if (/incorrect current password|current password is incorrect|hindi tama ang kasalukuyang password/i.test(message)) return codedMessages.current_password_invalid;
  if (/^(?:wrong|incorrect|invalid) password[.!]?$/i.test(message)) return codedMessages.wrong_password;
  if (/^(?:user|account) (?:not found|does not exist)[.!]?$/i.test(message)) return codedMessages.user_not_found;
  if (/email not confirmed/i.test(message)) return codedMessages.email_not_confirmed;
  if (message === 'Student already exists') return codedMessages.student_already_exists;
  if (/email.*(?:already|registered)|already.*(?:registered|email)|user already exists/i.test(message)) return codedMessages.email_exists;
  if (/new password should be different|same password/i.test(message)) return codedMessages.same_password;
  if (/password should|password must|weak password/i.test(message)) return codedMessages.weak_password;
  if (/(?:passwords? (?:do not|don't|does not) match)|hindi mag(?:kapareho|katugma) ang (?:mga )?password/i.test(message)) return codedMessages.password_mismatch;
  if (/otp already verified|(?:otp|code) already used/i.test(message)) return codedMessages.otp_used;
  if (/no otp session/i.test(message)) return codedMessages.otp_session_not_found;
  if (/(?:otp|code|token).*(?:has )?expired|expired.*(?:otp|code|token)/i.test(message)) return codedMessages.otp_expired;
  if (/(?:invalid|incorrect).*(?:otp|verification code|totp|authenticator)|(?:otp|verification code).*(?:invalid|incorrect)|verification failed/i.test(message)) return codedMessages.otp_invalid;
  if (/too many|rate limit|security purposes.*seconds|maximum resend|please wait.*seconds/i.test(message)) return 'Masyadong maraming pagsubok. Maghintay sandali bago subukan muli.';
  if (/invalid email|email.*invalid|^(?:Ilagay|Maglagay) (?:ng|ang) wastong email(?: address)?[.!]?$|^Hindi wasto(?:ng| ang) email(?: address)?[.!]?$/i.test(message)) return codedMessages.invalid_email;
  if (/(?:session|jwt).*(?:expired|invalid)/i.test(message)) return 'Nag-expire na ang session. Mag-login muli.';
  if (status === 401) return 'Mag-login muli upang magpatuloy.';
  if (/failed to fetch|fetch failed|network request failed|network error|offline|load failed|timeout|timed out|unable to connect/i.test(message)) return 'Hindi makakonekta. Suriin ang internet at subukan muli.';
  if (code === '23505' || /duplicate key/i.test(message)) return 'May kaparehong tala na. Suriin ang inilagay.';
  if (status === 403 || code === '42501' || /permission denied|row.level security|access denied|not authorized|unauthorized/i.test(message)) return 'Wala kang pahintulot para rito.';
  // App-owned Tagalog can retain useful resource-specific instructions.
  const diagnostics = /PGRST\d|SQLSTATE|constraint|relation .*does not exist|column .*does not exist|stack trace|api[_ ]?key|service.role|Bearer\s/i;
  if (!diagnostics.test(message) && /^(hindi|kailangan|kailangang|ilagay|pumili|gumamit|walang|wala|mali|paso|kumpletuhin|magdagdag|maghintay|tapusin|kumpirmahin|suriin|sundin|hanggang|masyadong|nagbago|naipasa|naipadala|naitala|nagawa|bago|ang|pangalan|magsimula|mag-login|mag-log in|maglagay|pansamantalang|mukhang|dapat|hintaying|sumulat|lagyan|nakansela|nag-expire|humiling|naabot|nagamit|ulit|tanggapin|kulang|pakisubukan)\b/i.test(message)) return message;
  if (!diagnostics.test(message) && /^(may|mga)\s.*\b(ang|sa|na|ng)\b/i.test(message)) return message;
  if (!diagnostics.test(message) && /^(?:(?:nai-|naka-|nag-|na-|mag-|i-)\p{L}+|awtomatikong|nakopya)\b/iu.test(message)) return message;
  if (!diagnostics.test(message) && /^(?:PDF|PNG|JPG|WEBP)\b.*\b(lamang|ang|na|ng)\b/.test(message)) return message;
  return fallback;
}

type FormControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

export function nativeValidationMessage(control: FormControl): string {
  const v = control.validity;
  if (v.valueMissing) {
    if (control instanceof HTMLSelectElement) return 'Pumili ng isang opsyon.';
    if (control instanceof HTMLInputElement && control.type === 'checkbox') return 'Lagyan muna ng tsek ang kahong ito.';
    if (control instanceof HTMLInputElement && control.type === 'radio') return 'Pumili ng isang opsyon.';
    if (control instanceof HTMLInputElement && control.type === 'file') return 'Pumili muna ng file.';
    return 'Kailangang punan ang patlang na ito.';
  }
  if (v.typeMismatch) return control instanceof HTMLInputElement && control.type === 'email' ? 'Hindi wastong email.' : 'Ilagay ang wastong URL, gaya ng https://halimbawa.com.';
  if (v.badInput) return 'Ilagay ang wastong numero o petsa.';
  if (v.tooShort) return `Gumamit ng hindi bababa sa ${'minLength' in control ? control.minLength : 0} karakter.`;
  if (v.tooLong) return `Hanggang ${'maxLength' in control ? control.maxLength : 0} karakter lamang ang maaaring ilagay.`;
  if (v.rangeUnderflow) return `Ang halaga ay dapat ${'min' in control ? control.min : ''} o higit pa.`;
  if (v.rangeOverflow) return `Ang halaga ay dapat ${'max' in control ? control.max : ''} o mas mababa.`;
  if (v.stepMismatch) return `Ilagay ang halagang naaayon sa pagitan na ${'step' in control ? control.step || '1' : '1'}.`;
  if (v.patternMismatch) return control.getAttribute('pattern') === '[0-9]{6}' ? 'Ilagay ang kumpletong code na may 6 na numero.' : 'Sundin ang hinihinging anyo para sa bahaging ito.';
  return v.customError ? tagalogError(control.validationMessage) : 'Suriin ang inilagay sa bahaging ito.';
}

/** Keep native constraint validation, including its focus and submission blocking. */
export function installTagalogValidation(root: Document): () => void {
  const owned = new WeakSet<FormControl>();
  const isControl = (target: EventTarget | null): target is FormControl => target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;
  const invalid = (event: Event) => {
    if (!isControl(event.target)) return;
    const control = event.target;
    const custom = control.validity.customError && !owned.has(control);
    control.setCustomValidity(nativeValidationMessage(control));
    if (!custom) owned.add(control);
  };
  const clear = (event: Event) => {
    if (isControl(event.target) && owned.has(event.target)) {
      event.target.setCustomValidity('');
      owned.delete(event.target);
    }
  };
  const reset = (event: Event) => {
    if (!(event.target instanceof HTMLFormElement)) return;
    for (const control of event.target.elements) if (isControl(control) && owned.has(control)) { control.setCustomValidity(''); owned.delete(control); }
  };
  root.addEventListener('invalid', invalid, true);
  root.addEventListener('input', clear, true);
  root.addEventListener('change', clear, true);
  root.addEventListener('reset', reset, true);
  return () => {
    root.removeEventListener('invalid', invalid, true);
    root.removeEventListener('input', clear, true);
    root.removeEventListener('change', clear, true);
    root.removeEventListener('reset', reset, true);
  };
}
