'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { Button, Card, Field, Input } from '@/components/ui';

const strong = (p: string) => p.length >= 10 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p);

function Form() {
  const token = useSearchParams().get('token') ?? '';
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const problem = pw && !strong(pw) ? 'Tối thiểu 10 ký tự, gồm chữ hoa, chữ thường và số' : pw2 && pw !== pw2 ? 'Mật khẩu nhập lại không khớp' : undefined;
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(undefined);
    try { await api('/auth/reset-password', { body: { token, newPassword: pw }, skipRefresh: true }); setDone(true); }
    catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md space-y-4 p-6">
        <h1 className="text-xl font-semibold">Đặt mật khẩu mới</h1>
        {!token ? <p role="alert" className="text-sm text-danger">Liên kết không hợp lệ.</p> : done ? (
          <p role="status" className="text-sm">Đã đặt mật khẩu. <Link href="/login" className="text-primary underline">Đăng nhập</Link></p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <Field label="Mật khẩu mới" error={problem}><Input type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
            <Field label="Nhập lại mật khẩu"><Input type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
            <Button type="submit" className="w-full" loading={busy} disabled={!strong(pw) || pw !== pw2}>Lưu mật khẩu</Button>
          </form>
        )}
      </Card>
    </main>
  );
}
export default function ResetPassword() { return <Suspense><Form /></Suspense>; }
