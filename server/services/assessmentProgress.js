const { UUID, failure, rpcFailure } = require('./progressEvents');

// Read only receipts belonging to this learner and this assessment attempt.
// Never return the answer key, accuracy, or correctness before submission.
async function loadAssessmentProgress(client, studentId, attemptId) {
  if (!UUID.test(attemptId || '')) throw failure(400, 'INVALID_ASSESSMENT', 'Hindi wasto ang pagsusulit.');
  const attempt = await client.from('student_module_assessment_attempts').select('id,status')
    .eq('id', attemptId).eq('student_id', studentId).maybeSingle();
  if (attempt.error) throw rpcFailure(attempt.error);
  if (!attempt.data) throw failure(404, 'ASSESSMENT_NOT_FOUND', 'Hindi makita ang iyong pagsusulit.');
  const events = await client.from('student_progress_events')
    .select('id,content_id,assessment_item_id,content_attempt_id,request')
    .eq('student_id', studentId).eq('assessment_attempt_id', attemptId).eq('source', 'assessment')
    .not('response', 'is', null).not('content_attempt_id', 'is', null);
  if (events.error || !Array.isArray(events.data)) throw rpcFailure(events.error);
  const answers = events.data.map(event => {
    const duration = event.request?.durationSeconds;
    if (![event.id,event.content_id,event.assessment_item_id,event.content_attempt_id].every(id => UUID.test(id || ''))
      || typeof event.request?.transcript !== 'string'
      || (duration != null && (!Number.isInteger(duration) || duration < 0 || duration > 3600))) throw rpcFailure();
    return { event_id: event.id, content_id: event.content_id, assessment_item_id: event.assessment_item_id,
      content_attempt_id: event.content_attempt_id, transcript: event.request.transcript, durationSeconds: duration ?? null };
  });
  return { attempt_id: attemptId, status: attempt.data.status, answers };
}
module.exports = { loadAssessmentProgress };
