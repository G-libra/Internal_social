'use client';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { Button, Card, Field, Input } from '@/components/ui';
import { toast } from '@/stores/ui';
import { useAuth } from '@/stores/auth';
import Link from 'next/link';

const strong = (p: string) => p.length >= 10 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p);

export default function Settings() {
  const user = useAuth((s) => s.user);
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  async function change() {
    setBusy(true);
    try { await api('/auth/change-password', { body: { currentPassword: cur, newPassword: pw } }); toast.success('Đã đổi mật khẩu. Các thiết bị khác sẽ bị đăng xuất.'); setCur(''); setPw(''); setPw2(''); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }
  return (
    <>
      <h1 className="text-xl font-semibold">Cài đặt</h1>
      <Card className="space-y-3 p-4"><h2 className="font-semibold">Tài khoản</h2><p className="text-sm text-muted">{user?.fullName} · {user?.email}</p><p className="text-sm">Quyền riêng tư và thông tin hồ sơ được chỉnh trong <Link className="text-primary underline" href={`/profile/${user?.id}`}>trang hồ sơ cá nhân</Link>.</p></Card>
      <Card className="max-w-lg space-y-3 p-4">
        <h2 className="font-semibold">Đổi mật khẩu</h2>
        <Field label="Mật khẩu hiện tại"><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
        <Field label="Mật khẩu mới" error={pw && !strong(pw) ? 'Tối thiểu 10 ký tự, gồm chữ hoa, chữ thường và số' : undefined}><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Field label="Nhập lại mật khẩu mới" error={pw2 && pw !== pw2 ? 'Không khớp' : undefined}><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
        <Button loading={busy} disabled={!cur || !strong(pw) || pw !== pw2} onClick={() => void change()}>Đổi mật khẩu</Button>
      </Card>
    </>
  );
}
