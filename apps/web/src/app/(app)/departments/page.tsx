'use client';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { api } from '@/lib/api';
import { has } from '@/lib/perm';
import type { DeptNode, UserProfile } from '@/lib/types';
import { Avatar, Button, Card, Field, Input, Modal, Skeleton, Tabs } from '@/components/ui';
import { InfiniteList, usePaged } from '@/hooks/use-paged';
import { Feed } from '@/features/posts/feed';
import { useAuth } from '@/stores/auth';
import { toast } from '@/stores/ui';
import { useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/lib/api';

function Tree({ nodes, selected, onSelect, depth = 0 }: { nodes: DeptNode[]; selected?: string; onSelect: (d: DeptNode) => void; depth?: number }) {
  return (
    <ul role={depth === 0 ? 'tree' : 'group'} className="space-y-0.5">
      {nodes.map((n) => (
        <li key={n.id} role="treeitem" aria-selected={selected === n.id}>
          <button onClick={() => onSelect(n)} style={{ paddingLeft: 8 + depth * 14 }} className={`flex w-full items-center gap-1 rounded-lg py-1.5 pr-2 text-left text-sm hover:bg-subtle ${selected === n.id ? 'bg-primary/10 font-medium text-primary' : ''}`}>
            {n.children.length > 0 && <ChevronRight className="h-3.5 w-3.5 rotate-90" aria-hidden />}<span className="flex-1">{n.name}</span><span className="text-xs text-muted">{n.memberCount}</span>
          </button>
          {n.children.length > 0 && <Tree nodes={n.children} selected={selected} onSelect={onSelect} depth={depth + 1} />}
        </li>
      ))}
    </ul>
  );
}

function Members({ id }: { id: string }) {
  const q = usePaged<UserProfile>(['dept-members', id], '/users', { departmentId: id, limit: 24 });
  return <div className="grid gap-3 sm:grid-cols-2"><InfiniteList q={q} empty={{ title: 'Phòng ban chưa có nhân viên' }} render={(u) => <Card className="p-3"><Link href={`/profile/${u.id}`} className="flex items-center gap-3"><Avatar name={u.fullName} src={u.avatarUrl} /><span><span className="block font-medium">{u.fullName}</span><span className="text-xs text-muted">{u.position}</span></span></Link></Card>} /></div>;
}

function Inner() {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const params = useSearchParams();
  const tree = useQuery({ queryKey: ['dept-tree'], queryFn: () => api<DeptNode[]>('/departments/tree') });
  const [sel, setSel] = useState<DeptNode | undefined>();
  const [tab, setTab] = useState<'members' | 'posts'>('members');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ code: '', name: '' });
  const find = (n: DeptNode[], id: string): DeptNode | undefined => { for (const d of n) { if (d.id === id) return d; const c = find(d.children, id); if (c) return c; } };
  const current = sel ?? (params.get('selected') && tree.data ? find(tree.data, params.get('selected')!) : undefined);
  async function create() {
    try { await api('/departments', { body: { code: form.code, name: form.name, parentId: current?.id } }); toast.success('Đã tạo phòng ban'); setCreating(false); setForm({ code: '', name: '' }); await qc.invalidateQueries({ queryKey: ['dept-tree'] }); }
    catch (e) { toast.error(errorMessage(e)); }
  }
  return (
    <>
      <div className="flex items-center justify-between"><h1 className="text-xl font-semibold">Phòng ban</h1>{has(me, 'DEPARTMENT_MANAGE') && <Button size="sm" onClick={() => setCreating(true)}>Thêm phòng ban{current ? ` con của ${current.name}` : ''}</Button>}</div>
      <div className="grid gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
        <Card className="p-2">{tree.isPending ? <Skeleton className="h-40" /> : <Tree nodes={tree.data ?? []} selected={current?.id} onSelect={setSel} />}</Card>
        <div className="space-y-4">
          {!current ? <Card className="p-8 text-center text-muted">Chọn một phòng ban để xem thành viên và bài viết.</Card> : (
            <>
              <Card className="space-y-1 p-4"><h2 className="text-lg font-semibold">{current.name}</h2><p className="text-sm text-muted">{current.description}</p>{current.manager && <p className="text-sm">Trưởng phòng: <Link className="text-primary hover:underline" href={`/profile/${current.manager.id}`}>{current.manager.fullName}</Link></p>}</Card>
              <Tabs value={tab} onChange={setTab} items={[{ id: 'members', label: `Nhân viên (${current.memberCount})` }, { id: 'posts', label: 'Bài viết' }]} />
              {tab === 'members' ? <Members id={current.id} /> : <Feed key={current.id} params={{ departmentId: current.id }} showPinned={false} />}
            </>
          )}
        </div>
      </div>
      <Modal open={creating} onClose={() => setCreating(false)} title="Thêm phòng ban">
        <div className="space-y-3"><Field label="Mã phòng ban"><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="VD: PKT" /></Field><Field label="Tên phòng ban"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field><div className="flex justify-end"><Button disabled={!form.code || !form.name} onClick={() => void create()}>Tạo</Button></div></div>
      </Modal>
    </>
  );
}
export default function Departments() { return <Suspense><Inner /></Suspense>; }
