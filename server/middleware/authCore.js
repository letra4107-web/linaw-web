function bearerTokenFrom(authorization = '') {
  const match = String(authorization).match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function createAuthMiddleware(client) {
  async function requireAuth(req, res, next) {
    const token = bearerTokenFrom(req.headers.authorization);
    if (!token) return res.status(401).json({ error: "Mag-login muna upang magpatuloy." });
    let result;
    try {
      result = await client.auth.getUser(token);
    } catch {
      return res.status(503).json({ error: "Pansamantalang hindi magamit ang pagpapatunay ng account. Subukan muli." });
    }
    const { data, error } = result;
    if (error || !data?.user) {
      // Surface only a safe, local-development diagnostic. It identifies a
      // configuration/session mismatch without ever returning the bearer token.
      const detail = process.env.NODE_ENV === 'production' ? undefined : (error?.message || 'No authenticated user returned.');
      if (detail) console.warn('[auth validation]', detail);
      return res.status(401).json({ error: "Hindi wasto o paso na ang session. Mag-login muli.", ...(detail ? { detail } : {}) });
    }
    req.user = data.user;
    const opaqueSessionId = String(req.headers['x-session-id'] || '');
    if (/^[0-9a-f-]{36}$/i.test(opaqueSessionId)) {
      try {
        const session = await client.from('login_sessions').select('user_id,is_active,last_active_at').eq('id', opaqueSessionId).maybeSingle();
        if (session.data && (session.data.user_id !== data.user.id || session.data.is_active === false)) return res.status(401).json({ code: 'SESSION_REVOKED', error: 'Na-log out ang device na ito. Mag-login muli.' });
        if (session.data?.is_active && (!session.data.last_active_at || Date.now() - Date.parse(session.data.last_active_at) > 3 * 60 * 1000)) void client.from('login_sessions').update({ last_active_at: new Date().toISOString() }).eq('id', opaqueSessionId).eq('user_id', data.user.id).eq('is_active', true);
      } catch { /* migration may be rolling out; bearer validation remains authoritative */ }
    }
    return next();
  }
  function requireRole(...roles) {
    return async (req, res, next) => {
      try {
        const { data: profile, error } = await client.from('users').select('role, account_status, is_active, email_verified').eq('id', req.user.id).maybeSingle();
        if (error) return res.status(503).json({ error: "Pansamantalang hindi masuri ang pahintulot ng account. Subukan muli." });
        const role = String(profile?.role || '').trim().toLowerCase();
        if (!roles.includes(role) || profile?.is_active === false || ['disabled', 'archived'].includes(profile?.account_status)) {
          return res.status(403).json({ error: "Walang pahintulot ang tungkulin o katayuan ng account na ito." });
        }
        if (role !== 'student' && (!req.user.email_confirmed_at || profile?.email_verified !== true)) return res.status(403).json({code:'EMAIL_VERIFICATION_REQUIRED',error:'Kumpirmahin muna ang iyong email. Please verify your email first.'});
        if (role === 'teacher' && profile?.account_status === 'pending') return res.status(403).json({ code: 'TEACHER_ACTIVATION_REQUIRED', error: 'Palitan muna ang pansamantalang password at mag-login muli.' });
        req.userRole = role;
        return next();
      } catch {
        return res.status(503).json({ error: "Pansamantalang hindi masuri ang pahintulot ng account. Subukan muli." });
      }
    };
  }
  return { requireAuth, requireRole };
}

module.exports = { bearerTokenFrom, createAuthMiddleware };
