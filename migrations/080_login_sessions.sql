-- Per-device session registry. Raw Supabase tokens are never stored.
BEGIN;
CREATE TABLE IF NOT EXISTS public.login_sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_role TEXT NOT NULL CHECK (user_role IN ('parent','teacher','admin','student')),
  session_token_hash TEXT NOT NULL,
  device_type TEXT NOT NULL DEFAULT 'Unknown',
  device_name TEXT NOT NULL DEFAULT 'Unknown device',
  platform TEXT NOT NULL DEFAULT 'web' CHECK (platform IN ('web','android_app','ios_app')),
  browser TEXT,
  os TEXT,
  user_agent TEXT,
  ip_address INET,
  approx_location TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  logged_out_at TIMESTAMPTZ,
  logout_reason TEXT CHECK (logout_reason IS NULL OR logout_reason IN ('user','remote_user','admin_forced','expired')),
  is_active BOOLEAN NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX IF NOT EXISTS login_sessions_token_hash_idx ON public.login_sessions(session_token_hash);
CREATE INDEX IF NOT EXISTS login_sessions_user_active_idx ON public.login_sessions(user_id,is_active,last_active_at DESC);
ALTER TABLE public.login_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.login_sessions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.login_sessions TO service_role;
COMMIT;
NOTIFY pgrst,'reload schema';
