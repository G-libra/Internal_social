import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, errorMessage, getToken, setToken } from '@/lib/api';

const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data }), { status, headers: { 'content-type': 'application/json' } });
const fail = (status: number, code: string, message: string, details: unknown[] = []) =>
  new Response(JSON.stringify({ success: false, error: { code, message, details } }), { status });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); setToken(null); });
afterEach(() => vi.unstubAllGlobals());

describe('api client', () => {
  it('unwraps the success envelope and sends the bearer token + query string', async () => {
    setToken('tok');
    fetchMock.mockResolvedValueOnce(ok({ hello: 'world' }));
    const r = await api<{ hello: string }>('/posts', { query: { limit: 5, q: 'a b', skip: undefined } });
    expect(r).toEqual({ hello: 'world' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/posts?limit=5&q=a+b');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('throws ApiError with code/details from the error envelope', async () => {
    fetchMock.mockResolvedValueOnce(fail(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', ['content should not be empty']));
    await expect(api('/posts', { body: {} })).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
    fetchMock.mockResolvedValueOnce(fail(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', ['content should not be empty']));
    const e = await api('/x', { body: {} }).catch((x) => x);
    expect(errorMessage(e)).toContain('content should not be empty');
  });

  it('refreshes once on 401 and retries with the new token (concurrent calls share one refresh)', async () => {
    setToken('old');
    let refreshes = 0;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === '/api/v1/auth/refresh') { refreshes++; return ok({ accessToken: 'new', user: { id: '1', permissions: {} } }); }
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer new' ? ok({ fine: true }) : fail(401, 'UNAUTHENTICATED', 'expired');
    });
    const [a, b] = await Promise.all([api('/a'), api('/b')]);
    expect(a).toEqual({ fine: true });
    expect(b).toEqual({ fine: true });
    expect(refreshes).toBe(1);
    expect(getToken()).toBe('new');
  });

  it('does not loop when refresh fails', async () => {
    setToken('old');
    fetchMock.mockImplementation(async (url: string) => (url === '/api/v1/auth/refresh' ? fail(401, 'UNAUTHENTICATED', 'no') : fail(401, 'UNAUTHENTICATED', 'expired')));
    await expect(api('/a')).rejects.toBeInstanceOf(ApiError);
  });

  it('maps network failures to a friendly NETWORK error', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(api('/a')).rejects.toMatchObject({ code: 'NETWORK', status: 0 });
  });
});
