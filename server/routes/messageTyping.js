const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const { supabaseAdmin } = require('../config/supabase');
const { userLimiter } = require('../lib/rateLimiters');
const { createMessageTypingService } = require('../services/messageTyping');
const service = createMessageTypingService(supabaseAdmin);
const router = express.Router();
router.use(requireAuth, requireRole('parent', 'teacher'), userLimiter({ windowMs: 60_000, limit: 90 }));
router.post('/typing', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try { res.json(await service.exchange(req.user.id, req.userRole, req.body)); }
  catch (error) { res.status(error.status || 503).json({ error: error.status ? error.message : 'Hindi makuha ang typing status.' }); }
});
module.exports = router;
