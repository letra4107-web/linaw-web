if(process.env.NODE_ENV==='production')void require('./config/mailer').checkMailProvider();
// In local development, use this repository's server/.env even if a terminal
// has stale Supabase variables from another project. Production continues to
// use its platform-provided environment configuration.
if (require.main === module) {
  require('dotenv').config({ path: require('node:path').join(__dirname, '.env'), override: process.env.NODE_ENV !== 'production' });
}
const { assertServerConfig } = require('./config/validateConfig');
assertServerConfig();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const adminRoutes = require('./routes/admin');
const teacherRoutes = require('./routes/teacher');
const parentRoutes = require('./routes/parent');
const studentRoutes = require('./routes/student');
const ttsRoutes = require('./routes/tts');
const { createTtsRouter, publicAudioCache } = require('./routes/tts');
const { publicTtsLimiter } = require('./lib/rateLimiters');
const notificationsRoutes = require('./routes/notifications');
const authEventsRoutes = require('./routes/authEvents');
const { requestObservability } = require('./middleware/observability');
const { auditTrail } = require('./middleware/auditTrail');

const app = express();
const apiCompatibilityVersion = String(process.env.API_COMPATIBILITY_VERSION || '3');
const appVersion = String(process.env.APP_VERSION || require('./package.json').version);
const commit = String(process.env.GIT_COMMIT_SHA || '').slice(0, 12) || null;
app.disable('x-powered-by');
app.set('trust proxy', 1);

const configuredOrigins = String(process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(helmet({
  // This server returns JSON/audio data rather than rendering the frontend.
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: false,
  strictTransportSecurity: process.env.NODE_ENV === 'production' ? undefined : false,
}));
app.use(cors({
  origin(origin, callback) {
    if (!origin || configuredOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin not allowed by CORS.'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type', 'X-Session-Id'],
  exposedHeaders: ['X-API-Compatibility-Version', 'X-Request-ID', 'RateLimit', 'RateLimit-Policy', 'Retry-After'],
  maxAge: 86400,
}));
app.use(express.json({ limit: '1mb', strict: true }));
app.use(requestObservability);
app.use(auditTrail);
app.use((req, res, next) => {
  res.setHeader('X-API-Compatibility-Version', apiCompatibilityVersion);
  next();
});
app.use((req, res, next) => {
  req.setTimeout(30_000);
  res.setTimeout(30_000);
  next();
});
app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000,
  // A generous shared-IP safety net for classrooms; sensitive operations use
  // stricter authenticated-user limiters inside their route modules.
  limit: 3000,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => req.path === '/health',
  message: { error: "Masyadong maraming kahilingan. Maghintay sandali at subukan muli." },
}));

app.get('/api/health', (_req, res) => res.json({
  ok: true,
  environment: process.env.NODE_ENV || 'development',
  timestamp: new Date().toISOString(),
  version: appVersion,
  commit,
  apiCompatibilityVersion,
}));
app.use('/api/auth',require('./routes/accountEmail'));
app.use('/api/auth/teacher-onboarding', require('./routes/teacherOnboarding'));
app.use('/api/admin', adminRoutes);
app.use('/api/learning-history', require('./routes/learningHistory'));
app.use('/api/teacher', teacherRoutes);
app.use('/api/reading-activities', require('./routes/teacherReading'));
app.use('/api/parent', parentRoutes);
app.use('/api/messages', require('./routes/messageTyping'));
app.use('/api/student', studentRoutes);
app.get('/api/reading-assistant-settings', require('./middleware/auth').requireAuth, require('./middleware/auth').requireRole('admin','teacher','parent','student'), async(_req,res)=>{try{const {data,error}=await require('./config/supabase').supabaseAdmin.from('system_settings').select('settings').eq('key','global').maybeSingle();if(error)throw error;const value=data?.settings || {};return res.json({settings:{defaultReadingRate:value.defaultReadingRate ?? 1,slowReadingRate:value.slowReadingRate ?? 0.75,feedbackAutoPlay:value.feedbackAutoPlay ?? true}});}catch{return res.status(503).json({error:'Hindi makuha ang mga setting ng reading assistant.'});}});
app.use('/api/tts', ttsRoutes);
app.use('/api/phonetic-recognition', require('./routes/phoneticRecognition'));
// The landing-page read-aloud control uses the same server-side ElevenLabs
// implementation, with an IP-based cap because visitors are not signed in.
app.use('/api/public/tts', createTtsRouter({ authMiddleware: (_req, _res, next) => next(), limiter: publicTtsLimiter, cache: publicAudioCache }));
app.use('/api/notifications', notificationsRoutes);
app.use('/api/auth/email-verification', require('./routes/emailVerification'));
app.use('/api/auth', require('./routes/accountRecovery'));
app.use('/api/auth', authEventsRoutes);
app.use('/api', require('./routes/sessions'));
app.use((req, res) => res.status(404).json({ error: "Hindi makita ang hiniling na pahina o impormasyon." }));
app.use((err, req, res, _next) => {
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: "Hindi wasto ang anyo ng ipinadalang kahilingan." });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: "Masyadong malaki ang ipinadalang kahilingan." });
  if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: "Masyadong malaki ang PDF. Hanggang 15 MB lamang." });
  if (err?.message === "Mga PDF lamang ang pinapayagan.") return res.status(400).json({ error: err.message });
  if (err?.message === 'Origin not allowed by CORS.') return res.status(403).json({ error: "Hindi pinapayagan ang pinagmulan ng kahilingan." });
  console.error('[unhandled]', { requestId: req.requestId, code: err?.code, name: err?.name });
  return res.status(500).json({ error: "May problema sa server. Subukan muli mamaya." });
});

const PORT = process.env.PORT || 4000;
let server;
if (require.main === module) {
  server = app.listen(PORT, () => console.log(`LinawLetra web API listening on :${PORT}`));
  server.requestTimeout = 35_000;
  server.headersTimeout = 40_000;
  server.keepAliveTimeout = 5_000;
}

module.exports = { app, server };
