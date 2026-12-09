import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AuthShell, PasswordInput, PasswordStrengthMeter } from '../../components/auth/AuthShell';
import { useAuth } from '../../lib/auth/AuthContext';
import { supabase } from '../../lib/supabaseClient';
import { api } from '../../lib/api';
import { showFormFeedback } from '../../lib/formFeedback';

export default function TeacherFirstPassword() {
  const { user, identity, loading } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (loading) return <p role="status">Sinusuri ang account…</p>;
  if (!user || identity?.role !== 'teacher') return <Navigate to="/login" replace />;
  if (!identity.emailVerified) return <Navigate to="/verify-email" state={{ email: user.email }} replace />;
  if (!identity.teacherPending) return <Navigate to="/teacher" replace />;
  return <AuthShell title="Palitan ang pansamantalang password" subtitle="Mag-login muli pagkatapos magpalit upang ma-activate ang iyong account.">
    <form className="flex flex-col gap-4" onSubmit={async event => {
      event.preventDefault(); if (busy) return; setError('');
      if (password !== confirmation) { setError('Hindi magkatugma ang mga password.'); return; }
      setBusy(true);
      try {
        if (identity.mustChangePassword) await api('/auth/teacher-onboarding/password', { method: 'POST', auth: true, body: { password } });
        await supabase.auth.signOut();
        showFormFeedback('Mag-login gamit ang bago mong password upang ma-activate ang account.');
        navigate('/login', { replace: true });
      } catch (failure) { setError(failure instanceof Error ? failure.message : 'Hindi mapalitan ang password.'); }
      finally { setBusy(false); }
    }}>
      {identity.mustChangePassword && <><label htmlFor="first-password">Bagong password</label><PasswordInput id="first-password" value={password} onChange={setPassword} autoComplete="new-password" /><PasswordStrengthMeter password={password} /><label htmlFor="first-confirmation">Ulitin ang bagong password</label><PasswordInput id="first-confirmation" value={confirmation} onChange={setConfirmation} autoComplete="new-password" /></>}
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy} className="min-h-12 rounded-2xl bg-[var(--color-primary)] p-3 font-bold text-white">{busy ? 'Sandali…' : identity.mustChangePassword ? 'I-save at mag-login muli' : 'Mag-login muli'}</button>
    </form>
  </AuthShell>;
}
