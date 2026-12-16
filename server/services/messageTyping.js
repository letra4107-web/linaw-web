const { UUID, failure } = require('./progressEvents');

// Typing is transient metadata. Draft text is never sent or stored here.
function createMessageTypingService(client, now = Date.now) {
  const sessions = new Map();
  const lifetime = 7_000;
  return {
    async exchange(userId, role, body) {
      const { peerId, sessionId, sequence, typing } = body || {};
      if (!['parent','teacher'].includes(role) || !UUID.test(userId || '') || !UUID.test(peerId || '') || !UUID.test(sessionId || '') || !Number.isSafeInteger(sequence) || sequence < 0 || typeof typing !== 'boolean') {
        throw failure(400, 'INVALID_TYPING', 'Hindi wasto ang pag-uusap.');
      }
      const teacherId = role === 'teacher' ? userId : peerId;
      const parentId = role === 'parent' ? userId : peerId;
      const roster = await client.from('teacher_student_links').select('id, children!inner(parent_id)')
        .eq('teacher_id', teacherId).eq('children.parent_id', parentId).limit(1);
      if (roster.error) throw failure(503, 'TYPING_UNAVAILABLE', 'Hindi makuha ang typing status.');
      if (!roster.data?.length) throw failure(404, 'CONVERSATION_NOT_FOUND', 'Hindi makita ang pag-uusap.');
      const time = now();
      for (const [key, value] of sessions) if (value.expiresAt <= time) sessions.delete(key);
      const pair = `${teacherId}:${parentId}`;
      const key = `${pair}:${userId}:${sessionId}`;
      const previous = sessions.get(key);
      if (!previous || sequence > previous.sequence) {
        if (!previous && sessions.size >= 5_000) sessions.delete(sessions.keys().next().value);
        sessions.set(key, { pair, userId, sequence, typing, activeUntil: time + lifetime, expiresAt: time + 60_000 });
      }
      return { typing: [...sessions.values()].some(value => value.pair === pair && value.userId === peerId && value.typing && value.activeUntil > time) };
    },
  };
}

module.exports = { createMessageTypingService };
