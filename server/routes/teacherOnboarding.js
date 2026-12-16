const express = require('express');
const { supabaseAdmin } = require('../config/supabase');
const { requireAuth } = require('../middleware/auth');
const { userLimiter } = require('../lib/rateLimiters');

function createTeacherOnboardingRouter(client = supabaseAdmin, authenticate = requireAuth) {
  const router = express.Router();
  router.use(authenticate, userLimiter({ windowMs: 60_000, limit: 8 }));
  async function profile(req) {
    const result = await client.from('users').select('role, account_status, email_verified, must_change_password, password_changed_at').eq('id', req.user.id).single();
    if (result.error) throw result.error;
    return result.data;
  }
  router.post('/password', async (req, res) => {
    try {
      const account = await profile(req);
      if (account.role !== 'teacher' || account.account_status !== 'pending' || !account.must_change_password || !account.email_verified || !req.user.email_confirmed_at) return res.status(403).json({ error: 'Hindi pinapayagan ang pagpapalit na ito.' });
      const password = req.body?.password;
      if (typeof password !== 'string' || password.length < 8 || password.length > 128 || /\s/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) return res.status(400).json({ error: 'Gumamit ng 8–128 karakter na may malaking titik at numero, at walang espasyo.' });
      const changed = await client.auth.admin.updateUserById(req.user.id, { password });
      if (changed.error) return res.status(400).json({ error: 'Hindi mapalitan ang password. Gumamit ng bagong password at subukan muli.' });
      const saved = await client.from('users').update({ must_change_password: false, password_changed_at: new Date().toISOString() }).eq('id', req.user.id).eq('account_status', 'pending');
      if (saved.error) throw saved.error;
      // Access stays pending until a new password sign-in. Old access tokens
      // cannot use role-protected routes while the profile remains pending.
      return res.json({ success: true, loginRequired: true });
    } catch { return res.status(503).json({ error: 'Hindi makumpleto ang pagpapalit ng password. Subukan muli.' }); }
  });
  router.post('/activate', async (req, res) => {
    try {
      const account = await profile(req);
      if (account.role !== 'teacher' || !account.email_verified || !req.user.email_confirmed_at || account.must_change_password || !account.password_changed_at || account.account_status !== 'pending' || !(Date.parse(req.user.last_sign_in_at) > Date.parse(account.password_changed_at))) return res.status(403).json({ error: 'Mag-login muli gamit ang bago mong password upang ma-activate ang account.' });
      const saved = await client.from('users').update({ account_status: 'active', is_active: true }).eq('id', req.user.id).eq('account_status', 'pending');
      if (saved.error) throw saved.error;
      return res.json({ success: true });
    } catch { return res.status(503).json({ error: 'Hindi ma-activate ang account. Subukan muli.' }); }
  });
  return router;
}
module.exports = createTeacherOnboardingRouter();
module.exports.createTeacherOnboardingRouter = createTeacherOnboardingRouter;
