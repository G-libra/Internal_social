import { useAuth } from '@/stores/auth';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details: unknown[] = [], public requestId?: string) {
    super(message);
  }
}

let accessToken: string | null = null;
export const getToken = () => accessToken;
export const setToken = (t: string | null) => { accessToken = t; };

let refreshing: Promise<boolean> | null = null;
/** Single-flight refresh: concurrent 401s share one request (refresh tokens rotate, so double refresh would log the user out). */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const r = await fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'X-Requested-With': 'XMLHttpRequest' }, credentials: 'same-origin' });
      const j = await r.json();
      if (!j.success) return false;
      setToken(j.data.accessToken);
      useAuth.getState().setUser(j.data.user);
      return true;
    } catch { return false; }
    finally { setTimeout(() => { refreshing = null; }, 0); }
  })();
  return refreshing;
}

type Query = Record<string, string | number | boolean | undefined | null>;
export interface ReqOptions { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; query?: Query; form?: FormData; signal?: AbortSignal; skipRefresh?: boolean }

const qs = (q?: Query) => {
  if (!q) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export async function api<T = unknown>(path: string, o: ReqOptions = {}): Promise<T> {
  const send = () => fetch(`/api/v1${path}${qs(o.query)}`, {
    method: o.method ?? (o.body || o.form ? 'POST' : 'GET'),
    headers: {
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(o.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: o.form ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined),
    credentials: 'same-origin', signal: o.signal,
  });
  let res: Response;
  try { res = await send(); } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'NETWORK', 'Không có kết nối mạng. Vui lòng kiểm tra và thử lại.');
  }
  if (res.status === 401 && !o.skipRefresh && !path.startsWith('/auth/')) {
    if (await refreshSession()) res = await send();
    else useAuth.getState().clear();
  }
  let json: { success?: boolean; data?: T; error?: { code: string; message: string; details?: unknown[]; requestId?: string } };
  try { json = await res.json(); } catch { throw new ApiError(res.status, 'BAD_RESPONSE', 'Phản hồi không hợp lệ từ máy chủ'); }
  if (!res.ok || !json.success) {
    const e = json.error;
    throw new ApiError(res.status, e?.code ?? 'ERROR', e?.message ?? 'Đã xảy ra lỗi', e?.details ?? [], e?.requestId);
  }
  return json.data as T;
}

export const errorMessage = (e: unknown): string => {
  if (e instanceof ApiError) {
    const d = e.details.filter((x): x is string => typeof x === 'string');
    return d.length ? `${e.message}: ${d.join('; ')}` : e.message;
  }
  return e instanceof Error ? e.message : 'Đã xảy ra lỗi';
};
