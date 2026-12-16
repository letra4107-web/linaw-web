import { DateInput } from '../../components/forms/DateInput';
import { SearchableDropdown } from '../../components/forms/SearchableDropdown';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, BookOpen, CalendarDays, ClipboardCheck, CheckCircle2, FileText, LogIn, Monitor, Pencil, ShieldAlert, Smartphone, UserPlus, UsersRound, XCircle } from 'lucide-react';
import { api } from '../../lib/api';
import { AdminHero, AdminStats, Pagination } from './AdminPrimitives';


type Log = {
  id: string;
  actor_name: string | null;
  actor_role: string | null;
  action: string;
  module: string;
  status: 'successful' | 'failed';
  metadata: { platform?: string; device?: string; sessionStatus?: string };
  created_at: string;
};
type LoginSession = { id: string; user_role: string; device_name: string; browser: string | null; os: string | null; ip_address: string | null; last_active_at: string; is_active: boolean; users?: { name?: string; email?: string } | null };

const dateTime = (value: string) => new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila',
}).format(new Date(value));

const day = (value?: string) => value ? new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila',
}).format(new Date(value)) : '—';

const roleClass = (role: string | null) => `audit-role ${role || 'system'}`;

const actionIcon = (action: string) => {
  const value = action.toLowerCase();
  if (value.includes('login')) return <LogIn />;
  if (value.includes('create') || value.includes('register')) return <UserPlus />;
  if (value.includes('update') || value.includes('edit')) return <Pencil />;
  if (value.includes('module') || value.includes('material')) return <BookOpen />;
  if (value.includes('progress')) return <Award />;
  return <FileText />;
};

export default function AuditLogs() {
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState(''), [to, setTo] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Log | null>(null);
  const client = useQueryClient();
  const sessionsQuery = useQuery({ queryKey: ['admin-login-sessions', role, status], queryFn: () => api<{ sessions: LoginSession[] }>('/admin/audit-trail?status=active&page=1', { auth: true }) });
  const forceLogout = useMutation({ mutationFn: (id: string) => api(`/admin/sessions/${id}/force-logout`, { method: 'POST', auth: true }), onSuccess: () => void client.invalidateQueries({ queryKey: ['admin-login-sessions'] }) });

  const params = new URLSearchParams({ page: String(page), pageSize: '25' });
  if (search.trim()) params.set('search', search.trim());
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (role) params.set('role', role);
  if (status) params.set('status', status);

  const query = useQuery({
    queryKey: ['audit', params.toString()],
    queryFn: () => api<{ logs: Log[]; total: number; pageSize: number }>(`/admin/audit-logs?${params}`, { auth: true }),
  });
  const logs = query.data?.logs ?? [];
  const total = query.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / (query.data?.pageSize ?? 25)));
  const activeUsers = new Set(logs.map((log) => log.actor_name || log.actor_role || 'System')).size;
  const failed = logs.filter((log) => log.status === 'failed').length;
  const latest = logs[0]?.created_at;

  const resetFilters = () => { setSearch(''); setFrom(''); setTo(''); setRole(''); setStatus(''); setPage(1); };

  return (
    <div className="audit-reference mx-auto flex max-w-[1500px] flex-col gap-4 pb-8">
      <AdminHero title="Audit Trail" icon={<ClipboardCheck />} eyebrow="Monitoring and security" description="Track and review important activities in your system. Your records remain clear, secure, and easy to manage." />
      <AdminStats items={[{ value: total.toLocaleString(), label: 'Total Records', detail: 'All recorded activities', icon: <FileText /> }, { value: activeUsers, label: 'Active Users', detail: 'On this page of records', icon: <UsersRound /> }, { value: failed, label: 'Needs Attention', detail: 'Unsuccessful activities', icon: <ShieldAlert />, color: 'mint' }, { value: day(latest), label: 'Latest Activity', detail: 'Most recent record in the system', icon: <CalendarDays />, color: 'violet' }]} />

      <section className="audit-filterbar rounded-2xl border p-3 shadow-card"><label><span>Search user or action</span><input type="search" value={search} maxLength={160} placeholder="Name or action…" onChange={event => { setSearch(event.target.value); setPage(1); }} /></label><label><span>From date</span><DateInput type="date" aria-label="From date" value={from} max={to || undefined} onChange={event => { setFrom(event.target.value); setPage(1); }} /></label><label><span>To date</span><DateInput type="date" aria-label="To date" value={to} min={from || undefined} onChange={event => { setTo(event.target.value); setPage(1); }} /></label>
        <label>
          <span>Role</span>
          <SearchableDropdown value={role} onChange={(event) => { setRole(event.target.value); setPage(1); }}>
            <option value="">All users</option><option value="student">Students</option><option value="parent">Parents</option><option value="teacher">Teachers</option><option value="admin">Admin</option>
          </SearchableDropdown>
        </label>
        <label>
          <span>Status</span>
          <SearchableDropdown value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
            <option value="">All activities</option><option value="successful">Successful</option><option value="failed">Failed</option>
          </SearchableDropdown>
        </label>
        <button type="button" onClick={resetFilters}>Reset</button>
      </section>

      <section className="audit-table-card overflow-hidden rounded-[1.25rem] border shadow-card">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><div><h2 className="text-lg font-extrabold">Where users are logged in</h2><p className="text-sm opacity-70">Active sessions na maaaring i-revoke ng admin.</p></div></header>
        <div className="overflow-auto"><table className="w-full min-w-[760px] text-left"><thead><tr><th>User</th><th>Role</th><th>Device</th><th>Last active</th><th>Action</th></tr></thead><tbody>{sessionsQuery.data?.sessions.map(session => <tr key={session.id}><td><b>{session.users?.name || session.users?.email || 'Unknown user'}</b></td><td>{session.user_role}</td><td>{session.device_name} · {session.browser || 'Unknown'} · {session.os || 'Unknown'}</td><td>{dateTime(session.last_active_at)}</td><td><button type="button" disabled={forceLogout.isPending} onClick={() => { if (window.confirm('I-force logout ang session na ito?')) forceLogout.mutate(session.id); }}>Force logout</button></td></tr>)}{!sessionsQuery.isLoading && !sessionsQuery.data?.sessions.length && <tr><td colSpan={5} className="audit-empty">Walang active login sessions.</td></tr>}</tbody></table></div>
      </section>

      {query.error && <p role="alert" className="rounded-2xl bg-[var(--color-danger-soft)] p-4 text-[var(--color-danger)]">Hindi makuha ang mga tala ng pagsusuri.</p>}

      <section className="audit-table-card overflow-hidden rounded-[1.25rem] border shadow-card">
        <div className="max-h-[62vh] overflow-auto">
          <table className="w-full min-w-[1120px] text-left">
            <thead><tr><th>Date &amp; time</th><th>User</th><th>Role</th><th>Action</th><th>Platform</th><th>Session</th><th>Status</th><th>Details</th></tr></thead>
            <tbody>
              {query.isLoading && Array.from({ length: 7 }, (_, index) => <tr key={index}><td colSpan={8}><div className="audit-skeleton animate-pulse" /></td></tr>)}
              {!query.isLoading && logs.map((log) => <tr key={log.id}>
                <td><span className="audit-date-icon"><CalendarDays /></span><b>{dateTime(log.created_at)}</b></td>
                <td><span className="audit-user-avatar">{(log.actor_name || log.actor_role || 'S').slice(0, 2).toUpperCase()}</span><span><b>{log.actor_name || 'System'}</b><small>{log.actor_role ? `${log.actor_role} account` : 'System activity'}</small></span></td>
                <td><span className={roleClass(log.actor_role)}>{log.actor_role || 'system'}</span></td>
                <td><span className="audit-action-icon">{actionIcon(log.action)}</span><span><b>{log.action.replaceAll('.', ' · ')}</b><small>{log.module || 'System'}</small></span></td>
                <td><span className="audit-platform">{log.metadata.platform?.toLowerCase() === 'mobile' ? <Smartphone /> : <Monitor />}{log.metadata.platform || 'Web'}</span></td>
                <td className="audit-session">{log.metadata.sessionStatus || 'No active session'}</td>
                <td><span className={log.status === 'successful' ? 'audit-status success' : 'audit-status failed'}>{log.status === 'successful' ? <CheckCircle2 /> : <XCircle />}{log.status === 'successful' ? 'Successful' : 'Failed'}</span></td>
                <td><button type="button" onClick={() => setSelected(log)}>View details&nbsp; →</button></td>
              </tr>)}
              {!query.isLoading && !logs.length && <tr><td colSpan={8} className="audit-empty">There are no audit records for these filters.</td></tr>}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pages={pages} onChange={setPage} label={`Showing ${total ? ((page - 1) * (query.data?.pageSize ?? 25)) + 1 : 0}–${Math.min(page * (query.data?.pageSize ?? 25), total)} of ${total.toLocaleString()} records`} />
      </section>

      {selected && <div role="dialog" aria-modal="true" className="audit-modal" onMouseDown={() => setSelected(null)}>
        <article onMouseDown={(event) => event.stopPropagation()}>
          <header><div><p>Audit record</p><h2>Activity details</h2></div><button type="button" aria-label="Close" onClick={() => setSelected(null)}>×</button></header>
          <dl>
            <div><dt>User</dt><dd>{selected.actor_name || 'System'}</dd></div><div><dt>Role</dt><dd className="capitalize">{selected.actor_role || 'system'}</dd></div>
            <div><dt>Date &amp; time</dt><dd>{dateTime(selected.created_at)}</dd></div><div><dt>Status</dt><dd className="capitalize">{selected.status}</dd></div>
            <div><dt>Action</dt><dd>{selected.action.replaceAll('.', ' · ')}</dd></div><div><dt>Platform</dt><dd>{selected.metadata.platform || 'Web'}</dd></div>
            <div className="wide"><dt>Session</dt><dd>{selected.metadata.sessionStatus || 'No active session'}</dd></div>
            <div className="wide"><dt>Device / browser</dt><dd>{selected.metadata.device || 'Not available'}</dd></div>
          </dl>
        </article>
      </div>}
    </div>
  );
}
