'use client';
import { useState } from 'react';
import { dateTime } from '@/lib/format';
import { Badge, Button, Card, Input } from '@/components/ui';
import { InfiniteList, usePaged } from '@/hooks/use-paged';

interface Log { id: string; action: string; targetType: string | null; targetId: string | null; ip: string | null; userAgent: string | null; requestId: string | null; metadata: unknown; createdAt: string; user: { id: string; fullName: string } | null }
const DANGER = /FAILED|LOCK|DELETE|REUSE|SUSPEND|PERMISSION|MODERATED/;

export default function Audit() {
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const q = usePaged<Log>(['audit', action, from, to], '/admin/audit-logs', { limit: 50, action: action.trim() || undefined, from: from ? new Date(from).toISOString() : undefined, to: to ? new Date(to + 'T23:59:59').toISOString() : undefined });
  return (
    <>
      <h1 className="text-xl font-semibold">Nhật ký hoạt động (Audit Log)</h1>
      <p className="text-sm text-muted">Bản ghi chỉ được thêm, không thể sửa hoặc xóa (được cơ sở dữ liệu cưỡng chế).</p>
      <div className="grid gap-2 sm:grid-cols-3"><Input value={action} onChange={(e) => setAction(e.target.value.toUpperCase())} placeholder="Hành động, vd: LOGIN_FAILED" aria-label="Hành động" /><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Từ ngày" /><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Đến ngày" /></div>
      <Card className="divide-y divide-line">
        <InfiniteList q={q} skeleton={6} empty={{ title: 'Không có bản ghi' }} render={(l) => (
          <div className="p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2"><Badge tone={DANGER.test(l.action) ? 'danger' : 'primary'}>{l.action}</Badge><span className="font-medium">{l.user?.fullName ?? 'Hệ thống/ẩn danh'}</span>{l.targetType && <span className="text-muted">→ {l.targetType} {l.targetId?.slice(0, 8)}</span>}<span className="ml-auto text-xs text-muted">{dateTime(l.createdAt)} · {l.ip}</span><Button size="sm" variant="ghost" onClick={() => setOpen(open === l.id ? null : l.id)}>{open === l.id ? 'Ẩn' : 'Chi tiết'}</Button></div>
            {open === l.id && <pre className="mt-2 overflow-x-auto rounded bg-subtle p-2 text-xs">{JSON.stringify({ requestId: l.requestId, userAgent: l.userAgent, metadata: l.metadata }, null, 2)}</pre>}
          </div>
        )} />
      </Card>
    </>
  );
}
