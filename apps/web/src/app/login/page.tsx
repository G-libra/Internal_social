'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Building2 } from 'lucide-react';
import { ApiError, api, errorMessage, setToken } from '@/lib/api';
import { Button, Card, Field, Input } from '@/components/ui';
import { Captcha } from '@/components/layout/captcha';
import { useAuth } from '@/stores/auth';
import type { SessionUser } from '@/lib/types';
import Link from 'next/link';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [captcha, setCaptcha] = useState<string>();
  const [error, setError] = useState<string>();
  const [needCaptcha, setNeedCaptcha] = useState(false);
  const [busy, setBusy] = useState(false);
  const sso = process.env.NEXT_PUBLIC_SSO_URL;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(undefined);
    try {
      const r = await api<{ accessToken: string; user: SessionUser }>('/auth/login', { body: { email, password, remember, captchaToken: captcha }, skipRefresh: true });
      setToken(r.accessToken);
      useAuth.getState().setUser(r.user);
      const next = params.get('next');
      router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : '/'); // no open redirects
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError && (err.code === 'CAPTCHA_REQUIRED' || /CAPTCHA/i.test(err.message))) setNeedCaptcha(true);
    } finally { setBusy(false); }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md space-y-6 p-6 sm:p-8">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-fg"><Building2 aria-hidden /></span>
          <h1 className="text-xl font-semibold">Mạng xã hội nội bộ</h1>
          <p className="text-sm text-muted">Đăng nhập bằng tài khoản công ty</p>
        </div>
        <form onSubmit={submit} className="space-y-4" noValidate>
          {error && <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</div>}
          <Field label="Email"><Input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ten@company.local" /></Field>
          <Field label="Mật khẩu"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          {needCaptcha && <Captcha onToken={setCaptcha} />}
          <div className="flex items-center justify-between text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Ghi nhớ đăng nhập</label>
            <Link href="/forgot-password" className="text-primary hover:underline">Quên mật khẩu?</Link>
          </div>
          <Button type="submit" className="w-full" loading={busy} disabled={!email || !password}>Đăng nhập</Button>
          {sso && <a href={sso} className="block rounded-lg border border-line py-2 text-center text-sm hover:bg-subtle">Đăng nhập SSO</a>}
        </form>
      </Card>
    </main>
  );
}

export default function LoginPage() { return <Suspense><LoginForm /></Suspense>; }
