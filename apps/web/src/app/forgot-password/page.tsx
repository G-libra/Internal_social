'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { Button, Card, Field, Input } from '@/components/ui';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(undefined);
    try { await api('/auth/forgot-password', { body: { email }, skipRefresh: true }); setDone(true); }
    catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md space-y-4 p-6">
        <h1 className="text-xl font-semibold">Quên mật khẩu</h1>
        {done ? <p role="status" className="text-sm">Nếu email tồn tại trong hệ thống, liên kết đặt lại mật khẩu đã được gửi. Liên kết có hiệu lực 30 phút.</p> : (
          <form onSubmit={submit} className="space-y-4">
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <Field label="Email công ty"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Button type="submit" className="w-full" loading={busy}>Gửi liên kết</Button>
          </form>
        )}
        <Link href="/login" className="block text-center text-sm text-primary hover:underline">Quay lại đăng nhập</Link>
      </Card>
    </main>
  );
}
