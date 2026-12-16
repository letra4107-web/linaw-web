const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const { supabaseAdmin } = require('../config/supabase');
const { sessionHash, deviceInfo } = require('../lib/deviceInfo');

// Auth providers do not expose failed-password events to this application.
// Successful events are recorded only after a verified bearer session exists.
const router = express.Router();
router.post('/events', requireAuth, requireRole('admin', 'teacher', 'parent', 'student'), async (req, res) => {
  const type = String(req.body?.type || '');
  if (!['login', 'logout', 'password_reset'].includes(type)) return res.status(400).json({ error: "Hindi wasto ang uri ng pagpapatunay ng account." });
  const opaqueSessionId = String(req.headers['x-session-id'] || '');
  if (/^[0-9a-f-]{36}$/i.test(opaqueSessionId)) {
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const details = deviceInfo(req.headers['user-agent'], req.body?.platform);
    const row = { id: opaqueSessionId, user_id: req.user.id, user_role: req.userRole, session_token_hash: sessionHash(token), device_type: details.deviceType, device_name: details.deviceName, platform: details.platform, browser: details.browser, os: details.os, user_agent: String(req.headers['user-agent'] || '').slice(0, 1000), ip_address: String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim() || null, last_active_at: new Date().toISOString(), is_active: type !== 'logout', logged_out_at: type === 'logout' ? new Date().toISOString() : null, logout_reason: type === 'logout' ? 'user' : null };
    const { error } = await supabaseAdmin.from('login_sessions').upsert(row, { onConflict: 'id' });
    if (error) console.error('[auth session]', { code: error.code });
  }
  res.json({ success: true, type });
});
module.exports = router;
