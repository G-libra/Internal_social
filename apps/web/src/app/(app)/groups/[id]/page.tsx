'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import type { Brief, Group } from '@/lib/types';
import { Avatar, Badge, Button, Card, ErrorState, Select, Skeleton, Tabs } from '@/components/ui';
import { InfiniteList, usePaged } from '@/hooks/use-paged';
import { UserPicker } from '@/components/user-picker';
import { ComposerPrompt, Feed } from '@/features/posts/feed';
import { PostComposer } from '@/features/posts/composer';
import { Modal } from '@/components/ui';
import { toast } from '@/stores/ui';

type Member = { user: Brief; role: string; status: string };

function Members({ g, status }: { g: Group; status: 'ACTIVE' | 'PENDING' }) {
  const qc = useQueryClient();
  const q = usePaged<Member & { id: string }>(['group-members', g.id, status], `/groups/${g.id}/members`, { status });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['group-members', g.id] }); void qc.invalidateQueries({ queryKey: ['group', g.id] }); };
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); refresh(); } catch (e) { toast.error(errorMessage(e)); } };
  const items = { ...q, items: q.items.map((m) => ({ ...m, id: m.user.id })) };
  return (
    <div className="space-y-2">
      <InfiniteList q={items} empty={{ title: status === 'PENDING' ? 'Không có yêu cầu nào' : 'Chưa có thành viên' }} render={(m) => (
        <Card className="mb-2 flex items-center gap-3 p-3">
          <Avatar name={m.user.fullName} src={m.user.avatarUrl} /><Link href={`/profile/${m.user.id}`} className="flex-1 font-medium hover:underline">{m.user.fullName}</Link>
          {status === 'PENDING' ? (<><Button size="sm" onClick={() => void act(() => api(`/groups/${g.id}/join-requests/${m.user.id}`, { method: 'PATCH', body: { action: 'approve' } }))}>Duyệt</Button><Button size="sm" variant="secondary" onClick={() => void act(() => api(`/groups/${g.id}/join-requests/${m.user.id}`, { method: 'PATCH', body: { action: 'reject' } }))}>Từ chối</Button></>) : (
            <>
              {g.myMembership?.role === 'OWNER' && m.role !== 'OWNER' ? (
                <Select aria-label="Vai trò" className="w-auto" value={m.role} onChange={(e) => void act(() => api(`/groups/${g.id}/members/${m.user.id}/role`, { method: 'PUT', body: { role: e.target.value } }))}><option value="ADMIN">Admin</option><option value="MODERATOR">Moderator</option><option value="MEMBER">Thành viên</option></Select>
              ) : <Badge tone={m.role === 'MEMBER' ? 'muted' : 'primary'}>{m.role}</Badge>}
              {g.can.manageMembers && m.role !== 'OWNER' && <Button size="sm" variant="ghost" className="text-danger" onClick={() => window.confirm(`Xóa ${m.user.fullName} khỏi nhóm?`) && void act(() => api(`/groups/${g.id}/members/${m.user.id}`, { method: 'DELETE' }))}>Xóa</Button>}
            </>
          )}
        </Card>
      )} />
    </div>
  );
}

export default function GroupPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['group', id], queryFn: () => api<Group>(`/groups/${id}`) });
  const [tab, setTab] = useState<'posts' | 'members' | 'requests' | 'pending'>('posts');
  const [invite, setInvite] = useState<Brief[] | null>(null);
  const [composer, setComposer] = useState(false);
  if (q.isPending) return <Skeleton className="h-64 w-full" />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />;
  const g = q.data;
  const m = g.myMembership;
  const isMember = m?.status === 'ACTIVE';
  const mutate = async (fn: () => Promise<unknown>, ok?: string) => { try { await fn(); if (ok) toast.success(ok); await qc.invalidateQueries({ queryKey: ['group', id] }); await qc.invalidateQueries({ queryKey: ['groups'] }); } catch (e) { toast.error(errorMessage(e)); } };
  const canSee = g.privacy === 'PUBLIC' || isMember || g.can.manage;
  return (
    <>
      <Card className="overflow-hidden">
        <div className="h-32 bg-gradient-to-r from-primary/40 to-primary/10 sm:h-44" style={g.coverUrl ? { backgroundImage: `url(${g.coverUrl})`, backgroundSize: 'cover' } : undefined} />
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1"><h1 className="text-xl font-semibold">{g.name}</h1><p className="text-sm text-muted">{g.privacy === 'PRIVATE' ? 'Nhóm riêng tư' : 'Nhóm công khai'} · {g.memberCount} thành viên · Chủ nhóm: {g.owner.fullName}</p></div>
          {!m && <Button onClick={() => void mutate(() => api(`/groups/${id}/join`, { body: {} }), g.privacy === 'PRIVATE' ? 'Đã gửi yêu cầu tham gia' : 'Đã tham gia nhóm')}>{g.privacy === 'PRIVATE' ? 'Yêu cầu tham gia' : 'Tham gia'}</Button>}
          {m?.status === 'PENDING' && <Badge tone="warn">Đang chờ duyệt</Badge>}
          {m?.status === 'INVITED' && <><Button onClick={() => void mutate(() => api(`/groups/${id}/invitations/accept`, { body: {} }), 'Đã tham gia nhóm')}>Chấp nhận lời mời</Button><Button variant="secondary" onClick={() => void mutate(() => api(`/groups/${id}/invitations`, { method: 'DELETE' }))}>Từ chối</Button></>}
          {isMember && m?.role !== 'OWNER' && <Button variant="secondary" onClick={() => window.confirm('Rời khỏi nhóm?') && void mutate(() => api(`/groups/${id}/members/me`, { method: 'DELETE' }), 'Đã rời nhóm')}>Rời nhóm</Button>}
          {g.can.manageMembers && <Button variant="secondary" onClick={() => setInvite([])}>Mời thành viên</Button>}
        </div>
        <div className="px-4"><Tabs value={tab} onChange={setTab} items={[{ id: 'posts', label: 'Bài viết' }, { id: 'members', label: 'Thành viên' }, ...(g.can.manageMembers ? [{ id: 'requests' as const, label: 'Yêu cầu tham gia' }, { id: 'pending' as const, label: 'Bài chờ duyệt' }] : [])]} /></div>
      </Card>
      {!canSee ? <Card className="p-8 text-center text-muted">Đây là nhóm riêng tư. Hãy gửi yêu cầu tham gia để xem nội dung.</Card> : (
        <>
          {tab === 'posts' && <>{isMember && <ComposerPrompt groupId={id} onOpen={() => setComposer(true)} />}<Feed params={{ groupId: id }} /></>}
          {tab === 'members' && <Members g={g} status="ACTIVE" />}
          {tab === 'requests' && <Members g={g} status="PENDING" />}
          {tab === 'pending' && <Feed params={{ scope: 'pending', groupId: id }} showPinned={false} />}
        </>
      )}
      <Modal open={composer} onClose={() => setComposer(false)} title="Đăng vào nhóm" wide><PostComposer groupId={id} onDone={() => setComposer(false)} /></Modal>
      <Modal open={invite !== null} onClose={() => setInvite(null)} title="Mời thành viên">
        <div className="space-y-3"><UserPicker value={invite ?? []} onChange={setInvite} /><div className="flex justify-end"><Button disabled={!invite?.length} onClick={() => void mutate(() => api(`/groups/${id}/invitations`, { body: { userIds: invite!.map((u) => u.id) } }), 'Đã gửi lời mời').then(() => setInvite(null))}>Gửi lời mời</Button></div></div>
      </Modal>
    </>
  );
}
