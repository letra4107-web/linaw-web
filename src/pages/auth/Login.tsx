import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth/AuthContext';
import { tagalogError, validationErrorField } from '../../lib/validationMessages';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { dashboardPathForRole, resolveRole } from '../../lib/auth/resolveRole';
import {
  getSavedProfiles,
  clearSavedProfiles,
  removeSavedProfile,
  saveAuthProfile,
  updateSavedProfileToken,
  savedAvatarUrl,
  type SavedAuthProfile,
} from '../../lib/auth/savedProfiles';
import {
  AuthShell,
  ButtonSpinner,
  FieldError,
  IconInput,
  PasswordInput,
  isValidEmail,
  primaryButtonClass,
} from '../../components/auth/AuthShell';
import { cardStyle, CARD_COLORS } from '../../lib/cardStyle';
import { IconLabel } from '../../components/a11y/IconLabel';
import { trackEvent } from '../../lib/analytics';
import { showFormFeedback } from '../../lib/formFeedback';

interface FieldErrors {
  email?: string;
  password?: string;
}

const ROLE_LABEL: Record<SavedAuthProfile['role'], string> = {
  admin: 'Admin',
  parent: 'Magulang',
  student: 'Mag-aaral',
  teacher: 'Guro',
};

function initialsFor(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '🙂';
  return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase();
}

function SavedProfileAvatar({ profile, busy }: { profile: SavedAuthProfile; busy: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = savedAvatarUrl(profile.avatarUrl);
  if (busy) return <ButtonSpinner />;
  return url && failedUrl !== url
    ? <img src={url} alt={`Profile photo ni ${profile.displayName}`} className="h-full w-full object-cover" onError={() => setFailedUrl(url)} />
    : <span>{initialsFor(profile.displayName)}</span>;
}

function ProfilePicker({
  profiles,
  onPick,
  onRemove,
  onUseOtherAccount,
  busyUserId,
}: {
  profiles: SavedAuthProfile[];
  onPick: (profile: SavedAuthProfile) => void;
  onRemove: (userId: string) => void;
  onUseOtherAccount: () => void;
  busyUserId: string | null;
}) {
  return (
    <div className="flex flex-col gap-5">
      <p className="flex items-center justify-center gap-1.5 text-center text-sm font-medium text-[var(--color-text-muted)]">
        <span aria-hidden="true">⚡</span> Tap lang ang larawan mo — walang kailangang password
      </p>

      <div className="flex flex-col gap-3">
        {profiles.map((p, i) => {
          const brand = CARD_COLORS[i % CARD_COLORS.length];
          const busy = busyUserId === p.userId;
          return (
            <div key={p.userId} className="group relative">
              <button
                type="button"
                onClick={() => onPick(p)}
                disabled={busyUserId !== null}
                className="flex w-full items-center gap-4 rounded-2xl border p-4 pr-14 text-left shadow-card transition-all hover:-translate-y-0.5 hover:shadow-raised active:scale-[0.98] disabled:translate-y-0 disabled:opacity-60"
                style={cardStyle(brand, 10, 30)}
              >
                <span
                  className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full text-lg font-bold text-white shadow-md"
                  style={{ backgroundColor: `color-mix(in srgb, var(${brand}) 85%, black)` }}
                >
                  <SavedProfileAvatar profile={p} busy={busy} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-base font-semibold">{p.displayName}</span>
                    <span
                      className="shrink-0 rounded-full bg-white/70 px-2.5 py-0.5 text-xs font-semibold"
                      style={{ color: `color-mix(in srgb, var(${brand}) 80%, black)` }}
                    >
                      {ROLE_LABEL[p.role]}
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-[var(--color-text-muted)]">{p.email}</span>
                </span>
                <span className="shrink-0 text-xl text-[var(--color-text-muted)] transition-transform group-hover:translate-x-0.5" aria-hidden="true">
                  →
                </span>
              </button>
              <button
                type="button"
                onClick={() => onRemove(p.userId)}
                title="Hindi ikaw ito? Alisin sa listahan"
                aria-label="Hindi ikaw ito? Alisin sa listahan"
                className="absolute top-1/2 right-3 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)]"
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onUseOtherAccount}
        className="self-center rounded-full border border-[var(--color-border)] px-5 py-2.5 text-sm font-medium transition-colors hover:border-[var(--color-primary)] hover:text-[var(--color-primary)]"
      >
        <IconLabel icon="🔑" label="Gumamit ng ibang account" />
      </button>
    </div>
  );
}

export default function Login() {
  const { refreshIdentity } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savedProfiles, setSavedProfiles] = useState<SavedAuthProfile[]>(() => getSavedProfiles());
  // Saved profiles lead back to their dashboard; the picker always keeps a
  // visible option to use a different account or fall back to password login.
  const [showForm, setShowForm] = useState(() => getSavedProfiles().length === 0);
  const [reloginBusyId, setReloginBusyId] = useState<string | null>(null);

  const clearFieldError = (field: keyof FieldErrors) => {
    setFieldErrors((previous) => ({ ...previous, [field]: undefined }));
    setError(null);
  };

  const validate = (cleanEmail: string): FieldErrors => {
    const errors: FieldErrors = {};
    if (!cleanEmail) errors.email = 'Kailangang punan ang patlang na ito.';
    else if (!isValidEmail(cleanEmail)) errors.email = "Hindi wastong email.";
    if (!password) errors.password = 'Kailangang punan ang patlang na ito.';
    else if (/\s/.test(password)) errors.password = 'Hindi maaaring may espasyo ang password.';
    return errors;
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim().toLowerCase();
    const errors = validate(cleanEmail);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (signInError) throw signInError;
      if (!data.user) throw new Error('Hindi makumpleto ang pag-login.');

      const identity = await resolveRole(data.user);
      // Student accounts are created and managed by a parent. They do not need
      // an email verification code before they can begin reading practice.
      // Parents, teachers, and admins still require email verification.
      if (identity?.role !== 'student' && !identity?.emailVerified) {
        navigate('/verify-email', { state: { email: cleanEmail, userId: data.user.id } });
        return;
      }

      if (identity?.teacherPending) {
        if (identity.mustChangePassword) {
          navigate('/teacher-first-password', { replace: true });
          return;
        }
        await api('/auth/teacher-onboarding/activate', { method: 'POST', auth: true });
        await refreshIdentity();
      }

      // Store a one-tap ticket only after authentication and role resolution
      // succeed. Student saves replace any prior student ticket in this browser.
      if (identity && identity.role !== 'admin' && data.session?.refresh_token) {
        saveAuthProfile({ userId: data.user.id, role: identity.role, displayName: identity.displayName, email: data.user.email ?? cleanEmail, avatarUrl: identity.avatarUrl ?? undefined, refreshToken: data.session.refresh_token });
        setSavedProfiles(getSavedProfiles());
      } else if (identity) {
        clearSavedProfiles();
        setSavedProfiles([]);
      }
      if (identity) trackEvent('login_success', { role: identity.role });
      if (identity) showFormFeedback('Matagumpay kang naka-login.');
      navigate(identity ? dashboardPathForRole(identity.role) : '/verify-email', { replace: true });
    } catch (err) {
      // Supabase rejects password sign-in for an unconfirmed email before it
      // returns a session. Keep the email and send the user straight to the
      // OTP screen instead of leaving them at an error they cannot resolve.
      if (err instanceof Error && /email not confirmed/i.test(err.message)) {
        navigate('/verify-email', { state: { email: cleanEmail } });
        return;
      }
      const field = validationErrorField(err);
      const message = tagalogError(err, 'Hindi makapag-login ngayon. Subukan muli.');
      if (field === 'email' || field === 'password') {
        setFieldErrors({ [field]: message });
        document.getElementById(field)?.focus();
      } else setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRelogin = async (profile: SavedAuthProfile) => {
    setError(null);
    setReloginBusyId(profile.userId);
    try {
      const { data, error: refreshError } = await supabase.auth.refreshSession({
        refresh_token: profile.refreshToken,
      });
      if (refreshError || !data.session || !data.user) throw refreshError ?? new Error('Kailangan mo nang mag-login gamit ang password.');

      updateSavedProfileToken(profile.userId, data.session.refresh_token);

      const identity = await resolveRole(data.user);
      // A valid refresh-token exchange is already proof that this is a saved,
      // authenticated device session. Use the saved role as a safe fallback
      // if the profile lookup is temporarily unavailable, rather than sending
      // a one-tap user to the email-code screen.
      if (!identity || (identity.role !== 'student' && !identity.emailVerified)) { navigate('/verify-email', {state:{email:data.user.email,userId:data.user.id}}); return; }
      const role = identity.role;
      trackEvent('login_success', { role, saved_profile: true });
      showFormFeedback('Matagumpay kang naka-login.');
      navigate(dashboardPathForRole(role), { replace: true });
    } catch {
      // A dead/expired refresh token can't be used again -- drop it from the
      // picker and let the student fall back to the password form.
      removeSavedProfile(profile.userId);
      setSavedProfiles(getSavedProfiles());
      setError('Nag-expire na ang saved na session. Mag-login gamit ang password.');
      setShowForm(true);
    } finally {
      setReloginBusyId(null);
    }
  };

  const handleRemoveProfile = (userId: string) => {
    removeSavedProfile(userId);
    const next = getSavedProfiles();
    setSavedProfiles(next);
    if (next.length === 0) setShowForm(true);
  };

  return (
    <AuthShell
      eyebrow="Maligayang Pagbabalik!"
      title="Handa ka na bang magbasa?"
      subtitle="Mag-login para ipagpatuloy ang iyong paglalakbay sa pagbasa."
      cardColorVar="--color-brand-lavender"
      variant="login"
      footer={
        <>
          Wala ka pang account?{' '}
          <Link to="/signup" className="font-medium text-[var(--color-primary)] underline">
            Gumawa ng account
          </Link>
        </>
      }
    >
      {savedProfiles.length > 0 && !showForm && (
        <ProfilePicker
          profiles={savedProfiles}
          onPick={handleRelogin}
          onRemove={handleRemoveProfile}
          onUseOtherAccount={() => setShowForm(true)}
          busyUserId={reloginBusyId}
        />
      )}
      {error && !showForm && (
        <div className="mb-2">
          <FieldError message={error} />
        </div>
      )}

      {showForm && (
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <p className="auth-login-welcome" role="status">🦉 Masaya kang makita ulit!</p>
        {savedProfiles.length > 0 && (
          <button
            type="button"
            onClick={() => setShowForm(false)}
            className="flex min-h-8 items-center self-start text-sm font-bold text-[var(--color-primary)]"
          >
            ← Bumalik sa naka-save na profile
          </button>
        )}
        <div>
          <label htmlFor="email" className="mb-2 block text-xs font-extrabold tracking-[0.06em] uppercase">
            Email
          </label>
          <IconInput
            id="email"
            icon="✉️"
            type="email"
            required
            value={email}
            onChange={(e) => { setEmail(e.target.value); clearFieldError('email'); }}
            autoComplete="email"
            invalid={!!fieldErrors.email}
            aria-describedby={fieldErrors.email ? 'email-error' : undefined}
            className="min-h-15 rounded-[14px] border-[var(--color-brand-lavender)]/25 bg-[#FAF8F3] text-base focus-visible:bg-[#F4F0FF]"
          />
          {fieldErrors.email && (
            <div className="mt-2">
              <FieldError id="email-error" message={fieldErrors.email} />
            </div>
          )}
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label htmlFor="password" className="block text-xs font-extrabold tracking-[0.06em] uppercase">
              Password
            </label>
            <Link to="/forgot-password" className="text-sm font-bold text-[var(--color-primary)]">
              Nakalimutan ang password?
            </Link>
          </div>
          <PasswordInput
            id="password"
            value={password}
            onChange={(value) => { setPassword(value); clearFieldError('password'); }}
            autoComplete="current-password"
            invalid={!!fieldErrors.password}
            aria-describedby={fieldErrors.password ? 'password-error' : undefined}
            className="min-h-15 rounded-[14px] border-[var(--color-brand-lavender)]/25 bg-[#FAF8F3] text-base focus-visible:bg-[#F4F0FF]"
          />
          {fieldErrors.password && (
            <div className="mt-2">
              <FieldError id="password-error" message={fieldErrors.password} />
            </div>
          )}
        </div>
        <FieldError message={error ?? undefined} />
        <button type="submit" disabled={submitting} className={`${primaryButtonClass} min-h-14 rounded-3xl py-3.5 text-[17px]`}>
          {submitting && <ButtonSpinner />}
          <span>{submitting ? 'Naglo-login...' : 'Mag-login'}</span>
        </button>
      </form>
      )}
    </AuthShell>
  );
}
