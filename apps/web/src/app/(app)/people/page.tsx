'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { DeptNode, UserProfile } from '@/lib/types';
import { Avatar, Card, Input, Select } from '@/components/ui';
import { useDebounced } from '@/components/user-picker';
import { InfiniteList, usePaged } from '@/hooks/use-paged';
import { useUi } from '@/stores/ui';

const flat = (n: DeptNode[]): DeptNode[] => n.flatMap((d) => [d, ...flat(d.children)]);

export default function People() {
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const dq = useDebounced(q.trim());
  const depts = useQuery({ queryKey: ['dept-tree'], queryFn: () => api<DeptNode[]>('/departments/tree') });
  const list = usePaged<UserProfile>(['people', dq, dept], '/users', { q: dq || undefined, departmentId: dept || undefined, limit: 24 });
  const online = useUi((s) => s.online);
  return (
    <>
      <h1 className="text-xl font-semibold">Nhân sự</h1>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên, mã nhân viên…" aria-label="Tìm nhân sự" />
        <Select value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Phòng ban" className="sm:w-60"><option value="">Tất cả phòng ban</option>{flat(depts.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <InfiniteList q={list} empty={{ title: 'Không tìm thấy nhân sự phù hợp' }} render={(u) => (
          <Card className="mb-0 p-3"><Link href={`/profile/${u.id}`} className="flex items-center gap-3"><Avatar name={u.fullName} src={u.avatarUrl} online={online.has(u.id)} /><span className="min-w-0"><span className="block truncate font-medium">{u.fullName}</span><span className="block truncate text-xs text-muted">{u.position} · {u.department?.name}</span></span></Link></Card>
        )} />
      </div>
    </>
  );
}
