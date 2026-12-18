'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Building2, Calendar, Mail, MapPin, Phone } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { dateOnly } from '@/lib/format';
import type { Conversation, UserProfile } from '@/lib/types';
import { Avatar, Badge, Button, Card, ErrorState, Field, Input, Modal, Skeleton, Tabs, Textarea } from '@/components/ui';
import { Feed } from '@/features/posts/feed';
import { ReportDialog } from '@/features/posts/report-dialog';
import { useUi, toast } from '@/stores/ui';

function EditProfile({ u, open, onClose }: { u: UserProfile; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ bio: u.bio ?? '', phone: u.phone ?? '', workLocation: u.workLocation ?? '', skills: u.skills.join(', '), interests: u.interests.join(', '), showEmail: u.privacy?.showEmail ?? true, showPhone: u.privacy?.showPhone ?? true });
  const [images, setImages] = useState<{ avatarKey?: string; coverKey?: string }>({});
  const avatar = useRef<HTMLInputElement>(null);
  const cover = useRef<HTMLInputElement>(null);
  const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20);
  async function up(kind: 'avatarKey' | 'coverKey', file?: File | null) {
    if (!file) return;
    try { const form = new FormData(); form.append('file', file); const r = await api<{ storageKey: string }>('/uploads', { form }); setImages((p) => ({ ...p, [kind]: r.storageKey })); toast.info('Đã tải ảnh lên, nhấn Lưu để áp dụng'); } catch (e) { toast.error(errorMessage(e)); }
  }
  async function save() {
    try {
      await api(`/users/${u.id}`, { method: 'PATCH', body: { bio: f.bio, phone: f.phone || undefined, workLocation: f.workLocation || undefined, skills: list(f.skills), interests: list(f.interests), privacy: { showEmail: f.showEmail, showPhone: f.showPhone }, ...images } });
      toast.success('Đã cập nhật hồ sơ'); await qc.invalidateQueries({ queryKey: ['profile', u.id] }); onClose();
    } catch (e) { toast.error(errorMessage(e)); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Chỉnh sửa hồ sơ" wide>
      <div className="space-y-3">
        <div className="flex gap-2"><input ref={avatar} hidden type="file" accept=".jpg,.jpeg,.png,.webp" onChange={(e) => void up('avatarKey', e.target.files?.[0])} /><input ref={cover} hidden type="file" accept=".jpg,.jpeg,.png,.webp" onChange={(e) => void up('coverKey', e.target.files?.[0])} />
          <Button variant="secondary" onClick={() => avatar.current?.click()}>Đổi ảnh đại diện{images.avatarKey ? ' ✓' : ''}</Button><Button variant="secondary" onClick={() => cover.current?.click()}>Đổi ảnh bìa{images.coverKey ? ' ✓' : ''}</Button></div>
        <Field label="Giới thiệu"><Textarea value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} maxLength={2000} /></Field>
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Số điện thoại"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field><Field label="Địa điểm làm việc"><Input value={f.workLocation} onChange={(e) => setF({ ...f, workLocation: e.target.value })} /></Field></div>
        <Field label="Kỹ năng (cách nhau bởi dấu phẩy)"><Input value={f.skills} onChange={(e) => setF({ ...f, skills: e.target.value })} /></Field>
        <Field label="Sở thích (cách nhau bởi dấu phẩy)"><Input value={f.interests} onChange={(e) => setF({ ...f, interests: e.target.value })} /></Field>
        <fieldset className="space-y-1 text-sm"><legend className="font-medium">Quyền riêng tư</legend><label className="flex gap-2"><input type="checkbox" checked={f.showEmail} onChange={(e) => setF({ ...f, showEmail: e.target.checked })} />Hiển thị email với đồng nghiệp</label><label className="flex gap-2"><input type="checkbox" checked={f.showPhone} onChange={(e) => setF({ ...f, showPhone: e.target.checked })} />Hiển thị số điện thoại với đồng nghiệp</label></fieldset>
        <div className="flex justify-end"><Button onClick={() => void save()}>Lưu</Button></div>
      </div>
    </Modal>
  );
}

function People({ id, kind }: { id: string; kind: 'followers' | 'following' }) {
  const q = useQuery({ queryKey: [kind, id], queryFn: () => api<UserProfile[]>(`/users/${id}/${kind}`) });
  if (q.isPending) return <Skeleton className="h-24" />;
  return <div className="grid gap-3 sm:grid-cols-2">{q.data?.length ? q.data.map((u) => <Card key={u.id} className="p-3"><Link href={`/profile/${u.id}`} className="flex items-center gap-3"><Avatar name={u.fullName} src={u.avatarUrl} /><span><b className="block text-sm">{u.fullName}</b><span className="text-xs text-muted">{u.position}</span></span></Link></Card>) : <p className="text-sm text-muted">Chưa có ai.</p>}</div>;
}

export default function Profile() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const online = useUi((s) => s.online);
  const q = useQuery({ queryKey: ['profile', id], queryFn: () => api<UserProfile>(`/users/${id}`) });
  const [tab, setTab] = useState<'posts' | 'about' | 'followers' | 'following'>('posts');
  const [editing, setEditing] = useState(false);
  const [reporting, setReporting] = useState(false);
  if (q.isPending) return <Skeleton className="h-72 w-full" />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />;
  const u = q.data;
  async function follow() {
    try { await api(`/users/${id}/follow`, { method: u.isFollowing ? 'DELETE' : 'POST', body: u.isFollowing ? undefined : {} }); await qc.invalidateQueries({ queryKey: ['profile', id] }); } catch (e) { toast.error(errorMessage(e)); }
  }
  async function message() {
    try { const c = await api<Conversation>('/conversations', { body: { type: 'DIRECT', memberIds: [id] } }); router.push(`/messages?c=${c.id}`); } catch (e) { toast.error(errorMessage(e)); }
  }
  const row = (icon: React.ReactNode, v?: string | null) => v ? <li className="flex items-center gap-2 text-sm">{icon}{v}</li> : null;
  return (
    <>
      <Card className="overflow-hidden">
        <div className="h-36 bg-gradient-to-r from-primary/50 to-primary/10 sm:h-52" style={u.coverUrl ? { backgroundImage: `url(${u.coverUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined} />
        <div className="flex flex-wrap items-end gap-4 px-4 pb-4">
          <div className="-mt-12 rounded-full border-4 border-card"><Avatar name={u.fullName} src={u.avatarUrl} size={96} online={online.has(u.id)} /></div>
          <div className="min-w-0 flex-1 pt-2"><h1 className="text-xl font-semibold">{u.fullName}</h1><p className="text-sm text-muted">{u.position}{u.department && ` · ${u.department.name}`}</p><p className="text-sm text-muted"><button className="hover:underline" onClick={() => setTab('followers')}>{u.followerCount} người theo dõi</button> · <button className="hover:underline" onClick={() => setTab('following')}>{u.followingCount} đang theo dõi</button></p></div>
          <div className="flex gap-2">
            {u.isMe ? <Button onClick={() => setEditing(true)}>Chỉnh sửa hồ sơ</Button> : <><Button variant={u.isFollowing ? 'secondary' : 'primary'} onClick={() => void follow()}>{u.isFollowing ? 'Đang theo dõi' : 'Theo dõi'}</Button><Button variant="secondary" onClick={() => void message()}>Nhắn tin</Button><Button variant="ghost" onClick={() => setReporting(true)}>Báo cáo</Button></>}
          </div>
        </div>
        <div className="px-4"><Tabs value={tab} onChange={setTab} items={[{ id: 'posts', label: 'Bài viết' }, { id: 'about', label: 'Giới thiệu' }, { id: 'followers', label: 'Người theo dõi' }, { id: 'following', label: 'Đang theo dõi' }]} /></div>
      </Card>
      {tab === 'posts' && <Feed params={{ authorId: id }} showPinned={false} />}
      {tab === 'about' && (
        <Card className="space-y-4 p-4">
          {u.bio && <p className="whitespace-pre-wrap text-sm">{u.bio}</p>}
          <ul className="space-y-2">{row(<Briefcase className="h-4 w-4 text-muted" />, `Mã nhân viên: ${u.employeeId}`)}{row(<Building2 className="h-4 w-4 text-muted" />, u.department?.name)}{row(<Mail className="h-4 w-4 text-muted" />, u.email)}{row(<Phone className="h-4 w-4 text-muted" />, u.phone)}{row(<MapPin className="h-4 w-4 text-muted" />, u.workLocation)}{row(<Calendar className="h-4 w-4 text-muted" />, u.joinDate && `Gia nhập ${dateOnly(u.joinDate)}`)}</ul>
          {u.skills.length > 0 && <div><h2 className="mb-1 text-sm font-semibold">Kỹ năng</h2><div className="flex flex-wrap gap-1.5">{u.skills.map((s) => <Badge key={s} tone="primary">{s}</Badge>)}</div></div>}
          {u.interests.length > 0 && <div><h2 className="mb-1 text-sm font-semibold">Sở thích</h2><div className="flex flex-wrap gap-1.5">{u.interests.map((s) => <Badge key={s}>{s}</Badge>)}</div></div>}
        </Card>
      )}
      {(tab === 'followers' || tab === 'following') && <People id={id} kind={tab} />}
      {u.isMe && <EditProfile u={u} open={editing} onClose={() => setEditing(false)} key={String(editing)} />}
      <ReportDialog target={reporting ? { type: 'USER', id } : null} onClose={() => setReporting(false)} />
    </>
  );
}
