'use client';
import { Lock, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { has } from '@/lib/perm';
import type { Group } from '@/lib/types';
import { Badge, Button, Card, Field, Input, Modal, Select, Tabs, Textarea } from '@/components/ui';
import { useDebounced } from '@/components/user-picker';
import { InfiniteList, usePaged } from '@/hooks/use-paged';
import { useAuth } from '@/stores/auth';
import { toast } from '@/stores/ui';

export default function GroupsPage() {
  const router = useRouter();
  const me = useAuth((s) => s.user);
  const [tab, setTab] = useState<'mine' | 'all'>('mine');
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim());
  const list = usePaged<Group>(['groups', tab, dq], '/groups', { mine: tab === 'mine' ? true : undefined, q: dq || undefined });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', description: '', privacy: 'PUBLIC' as 'PUBLIC' | 'PRIVATE', requirePostApproval: false });
  async function create() {
    try { const g = await api<Group>('/groups', { body: f }); toast.success('Đã tạo nhóm'); router.push(`/groups/${g.id}`); } catch (e) { toast.error(errorMessage(e)); }
  }
  return (
    <>
      <div className="flex items-center justify-between"><h1 className="text-xl font-semibold">Nhóm & cộng đồng</h1>{has(me, 'GROUP_CREATE') && <Button onClick={() => setOpen(true)}>Tạo nhóm</Button>}</div>
      <Tabs value={tab} onChange={setTab} items={[{ id: 'mine', label: 'Nhóm của tôi' }, { id: 'all', label: 'Khám phá' }]} />
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm nhóm…" aria-label="Tìm nhóm" />
      <div className="grid gap-3 sm:grid-cols-2">
        <InfiniteList q={list} empty={{ title: tab === 'mine' ? 'Bạn chưa tham gia nhóm nào' : 'Không tìm thấy nhóm' }} render={(g) => (
          <Card className="space-y-2 p-4">
            <Link href={`/groups/${g.id}`} className="block font-semibold hover:underline">{g.name}</Link>
            <p className="line-clamp-2 text-sm text-muted">{g.description}</p>
            <div className="flex items-center gap-2 text-xs text-muted"><Users className="h-3.5 w-3.5" />{g.memberCount} thành viên {g.privacy === 'PRIVATE' && <Badge><Lock className="mr-1 h-3 w-3" />Riêng tư</Badge>}{g.myMembership && <Badge tone={g.myMembership.status === 'ACTIVE' ? 'ok' : 'warn'}>{g.myMembership.status === 'ACTIVE' ? 'Đã tham gia' : g.myMembership.status === 'PENDING' ? 'Chờ duyệt' : 'Được mời'}</Badge>}</div>
          </Card>
        )} />
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Tạo nhóm mới">
        <div className="space-y-3">
          <Field label="Tên nhóm"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={160} /></Field>
          <Field label="Mô tả"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <Field label="Quyền riêng tư"><Select value={f.privacy} onChange={(e) => setF({ ...f, privacy: e.target.value as 'PUBLIC' | 'PRIVATE' })}><option value="PUBLIC">Công khai (ai cũng có thể tham gia)</option><option value="PRIVATE">Riêng tư (cần duyệt)</option></Select></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.requirePostApproval} onChange={(e) => setF({ ...f, requirePostApproval: e.target.checked })} />Bài viết của thành viên cần được duyệt</label>
          <div className="flex justify-end"><Button disabled={f.name.trim().length < 2} onClick={() => void create()}>Tạo nhóm</Button></div>
        </div>
      </Modal>
    </>
  );
}
