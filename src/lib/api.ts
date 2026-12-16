import { supabase } from './supabaseClient';
import { tagalogError } from './validationMessages';

const API_URL = import.meta.env.VITE_API_URL;
const EXPECTED_API_COMPATIBILITY = import.meta.env.VITE_API_COMPATIBILITY_VERSION || '3';
let compatibilityWarningShown = false;

if (!API_URL) throw new Error('Missing VITE_API_URL in .env');

interface ApiOptions {
  method?: string;
  body?: unknown;
  auth?: boolean;
}

async function authorizationHeader() {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ? `Bearer ${data.session.access_token}` : null;
}

export async function api<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };

  if (opts.auth) {
    const authorization = await authorizationHeader();
    if (authorization) headers.Authorization = authorization;
    if (typeof window !== 'undefined') {
      const opaqueSessionId = window.sessionStorage.getItem('linawletra.auditSessionId.v1');
      if (opaqueSessionId) headers['X-Session-Id'] = opaqueSessionId;
    }
  }

  const res = await fetch(`${API_URL}${path}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });

  const apiCompatibility = res.headers.get('x-api-compatibility-version');
  if (!compatibilityWarningShown && apiCompatibility !== EXPECTED_API_COMPATIBILITY) {
    compatibilityWarningShown = true;
    console.warn('[LinawLetra] Frontend/API compatibility mismatch.', {
      expected: EXPECTED_API_COMPATIBILITY,
      received: apiCompatibility || 'missing',
    });
  }

  const contentType = res.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const message = typeof payload === 'object' && payload && 'error' in payload
      ? String((payload as { error: unknown }).error)
      : 'Hindi makumpleto ang kahilingan. Subukan muli.';
    const detail = typeof payload === 'object' && payload && 'detail' in payload
      ? String((payload as { detail: unknown }).detail)
      : '';
    const data = typeof payload === 'object' && payload ? payload as Record<string, unknown> : {};
    const original = { message: data.message || message, code: data.code, field: data.field, status: res.status, data };
    throw Object.assign(new Error(tagalogError(original)), { status: res.status, detail, code: data.code, field: data.field, data, rawMessage: message });
  }

  return payload as T;
}
