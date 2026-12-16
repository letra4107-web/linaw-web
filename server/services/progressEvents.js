const {readingGuidance}=require('../lib/readingGuidance');
const { compareReading } = require('../lib/readingAccuracy');
const { scorePronunciation, PRACTICE_PASSING_SCORE } = require('./mobileSpeechScoring');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const failure = (status, code, message) => Object.assign(new Error(message), { status, code });
const onlyKeys = (body, keys) => body && !Array.isArray(body) && typeof body === 'object'
  && Object.keys(body).every(key => keys.includes(key));
function rpcFailure(error) {
  if (['PT409', '40001', '40P01', '23505'].includes(error?.code)) return failure(409, 'PROGRESS_CONFLICT', "Nagbago ang nakatalang progreso. Ulitin ang parehong pagsubok o buksan muli ang pahina.");
  if (error?.code === '42501') return failure(403, 'PROGRESS_FORBIDDEN', "Hindi maaaring gamitin ng iyong account ang gawaing ito.");
  if (error?.code === 'P0002') return failure(404, 'PROGRESS_NOT_FOUND', "Hindi makita ang gawain sa pag-aaral.");
  if (error?.code === '22023') return failure(400, 'INVALID_PROGRESS_EVENT', "Hindi wasto ang sagot sa aralin.");
  if (error?.code === 'PT410') return failure(410, 'PROGRESS_EVENT_EXPIRED', "Paso na ang pagsubok at hindi naitala. Magsimula ng bagong pagsubok.");
  return failure(503, 'PROGRESS_DEPENDENCY_UNAVAILABLE', "Pansamantalang hindi maitala ang gantimpala. Nakatala pa rin ang iyong progreso. Ulitin ang parehong pagsubok mamaya.");
}
async function rpc(client, name, params) {
  let result;
  try { result = await client.rpc(name, params); } catch { throw rpcFailure(); }
  if (result?.error || !result?.data) throw rpcFailure(result?.error);
  return result.data;
}
async function requireProgressContract(client) {
  const data = await rpc(client, 'progress_contract_version', {});
  if (data.version !== 2) throw rpcFailure();
}
async function startProgressEvent(client, studentId, body, channel = 'mobile') {
  if (!onlyKeys(body, ['contentId', 'source', 'assessmentAttemptId', 'assessmentItemId', 'newAttempt']) || !UUID.test(body.contentId || '')
    || (body.newAttempt !== undefined && typeof body.newAttempt !== 'boolean')
    || !['practice', 'assessment'].includes(body.source)
    || (body.source === 'assessment' && (!UUID.test(body.assessmentAttemptId || '') || !UUID.test(body.assessmentItemId || '')))
    || (body.source === 'practice' && (body.assessmentAttemptId != null || body.assessmentItemId != null))) {
    throw failure(400, 'INVALID_PROGRESS_EVENT', "Kailangan ang wastong gawain at mga detalye ng pagsusulit.");
  }
  await requireProgressContract(client);
  const data = await rpc(client, 'start_student_progress_event', { p_student_id: studentId, p_content_id: body.contentId, p_source: body.source,
    p_assessment_attempt_id: body.assessmentAttemptId || null, p_assessment_item_id: body.assessmentItemId || null, p_channel: channel, p_new_attempt: body.newAttempt === true });
  if (!UUID.test(data.eventId || '') || !Number.isFinite(Date.parse(data.expiresAt))) throw rpcFailure();
  return data;
}
function validProgress(progress) {
  return progress && typeof progress.child_id === 'string' && Number.isSafeInteger(progress.xp) && progress.xp >= 0
    && Number.isSafeInteger(progress.total_attempts) && progress.total_attempts >= 0 && Array.isArray(progress.achievements);
}
function validBaseReward(reward, contentId, xpAwarded, replayed, attemptXp = 0) {
  return reward && reward.rewardType === 'content_practice' && reward.contentId === contentId
    && ['awarded','already_rewarded','not_eligible','not_applicable','legacy_review_required'].includes(reward.status)
    && reward.xpAwarded + attemptXp === xpAwarded && [0,50].includes(reward.xpAwarded) && [0,10].includes(attemptXp)
    && (reward.status === 'awarded' ? reward.xpAwarded === 50 && attemptXp === 0 && !replayed : reward.xpAwarded === 0)
    && (attemptXp === 0 || (!replayed && ['not_eligible','already_rewarded','legacy_review_required'].includes(reward.status)));
}
async function recordProgressEvent(client, studentId, eventId, body) {
  if (!UUID.test(eventId || '') || !onlyKeys(body, ['transcript', 'durationSeconds']) || typeof body.transcript !== 'string'
    || body.transcript.trim().length < 1 || body.transcript.length > 2000
    || (body.durationSeconds != null && (!Number.isInteger(body.durationSeconds) || body.durationSeconds < 0 || body.durationSeconds > 3600))) {
    throw failure(400, 'INVALID_PROGRESS_EVENT', "Kailangan ang wastong pagsubok, sagot, at tagal.");
  }
  await requireProgressContract(client);
  let lookup;
  try { lookup = await client.from('student_progress_events').select('id,student_id,content_id,expected_text,channel,source,assessment_item_id').eq('id', eventId).eq('student_id', studentId).maybeSingle(); }
  catch { throw rpcFailure(); }
  if (!lookup || lookup.error) throw rpcFailure(lookup?.error);
  const event = lookup.data;
  if (!event || event.student_id !== studentId) throw failure(404, 'PROGRESS_NOT_FOUND', "Hindi makita ang pagsubok sa aralin.");
  if (typeof event.expected_text !== 'string' || !event.expected_text.trim()) throw rpcFailure();
  if (!['mobile','web'].includes(event.channel) || !['practice','assessment'].includes(event.source)) throw rpcFailure();
  let score = event.channel === 'mobile'
    ? event.source === 'assessment'
      ? { accuracy: body.transcript === event.expected_text ? 100 : 0, correct: body.transcript === event.expected_text }
      : { accuracy: scorePronunciation(event.expected_text,body.transcript) }
    : compareReading(event.expected_text, body.transcript);
  if (event.source === 'assessment' && event.assessment_item_id) {
    const item = await client.from('reading_module_assessment_items').select('answer_options,correct_answer_index').eq('id', event.assessment_item_id).maybeSingle();
    if (item.error || !item.data) throw rpcFailure(item.error);
    if (Array.isArray(item.data.answer_options)) {
      const expected = item.data.answer_options[item.data.correct_answer_index];
      if (typeof expected !== 'string' || !item.data.answer_options.includes(body.transcript)) throw failure(400, 'INVALID_PROGRESS_EVENT', 'Piliin ang isa sa mga sagot.');
      const correct = body.transcript === expected;
      score = { accuracy: correct ? 100 : 0, correct };
    }
  }
  const correct = typeof score.correct === 'boolean' ? score.correct : score.accuracy >= PRACTICE_PASSING_SCORE;
  const data = await rpc(client, 'record_student_progress_event', { p_student_id: studentId, p_event_id: eventId,
    p_expected_text: event.expected_text, p_transcript: body.transcript, p_accuracy: score.accuracy, p_duration_seconds: body.durationSeconds ?? null, p_is_correct: correct });
  const attemptXp = data.attemptReward?.xpAwarded ?? 0;
  if (data.success !== true || !validProgress(data.progress) || data.progress.child_id !== studentId
    || typeof data.replayed !== 'boolean' || ![0,10,50].includes(data.xpAwarded)
    || !UUID.test(data.result?.attempt_id || '') || !Number.isInteger(data.result?.accuracy)
    || data.result.accuracy < 0 || data.result.accuracy > 100 || !Array.isArray(data.newlyPersistedAchievementIds)
    || !Number.isInteger(attemptXp) || ![0,10].includes(attemptXp)
    || !validBaseReward(data.baseReward,event.content_id,data.xpAwarded,data.replayed,attemptXp)
    || (attemptXp>0 && (!['mobile','web'].includes(event.channel) || event.source!=='practice' || score.accuracy>=PRACTICE_PASSING_SCORE))
    || (data.baseReward.xpAwarded>0 && (!['mobile','web'].includes(event.channel) || event.source!=='practice' || score.accuracy<PRACTICE_PASSING_SCORE))
    || (data.replayed && data.xpAwarded !== 0)) throw rpcFailure();
  if(event.channel==='web' && event.source==='practice' && !score.correct) data.result.guidance=readingGuidance(event.expected_text,score);
  data.attemptReward = { xpAwarded: attemptXp };
  // A verified-day trigger runs at commit. Refresh its fields rather than
  // returning the v2 function's snapshot taken before that trigger.
  let current;
  try{current=await client.from('child_progress').select('streak,longest_streak,last_practice_date').eq('child_id',studentId).maybeSingle();}catch{throw rpcFailure();}
  if(current.error || !current.data)throw rpcFailure(current.error);
  data.progress={...data.progress,...current.data};
  return data;
}
module.exports = { UUID, onlyKeys, failure, rpcFailure, requireProgressContract, startProgressEvent, recordProgressEvent, validProgress, validBaseReward };
