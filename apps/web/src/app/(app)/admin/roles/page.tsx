'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { Badge, Button, Card, ErrorState, Skeleton } from '@/components/ui';
import { toast } from '@/stores/ui';

type Scope = 'ALL' | 'DEPARTMENT' | 'GROUP' | 'OWN';
interface Data {
  permissions: { code: string; module: string; description: string | null }[];
  roles: { id: string; code: string; name: string; locked: boolean; userCount: number; permissions: { code: string; scope: Scope }[] }[];
}
const SCOPES: ('' | Scope)[] = ['', 'OWN', 'GROUP', 'DEPARTMENT', 'ALL'];
const LABEL: Record<string, string> = { '': '—', OWN: 'Của mình', GROUP: 'Nhóm', DEPARTMENT: 'Phòng ban', ALL: 'Tất cả' };

export default function Roles() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin-roles'], queryFn: () => api<Data>('/admin/roles') });
  const [draft, setDraft] = useState<Record<string, Record<string, '' | Scope>>>({});
  const [saving, setSaving] = useState<string | null>(null);
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />;
  const { roles, permissions } = q.data;
  const value = (r: Data['roles'][number], code: string): '' | Scope => draft[r.id]?.[code] ?? r.permissions.find((p) => p.code === code)?.scope ?? '';
  const dirty = (r: Data['roles'][number]) => Object.entries(draft[r.id] ?? {}).some(([c, s]) => s !== (r.permissions.find((p) => p.code === c)?.scope ?? ''));
  async function save(r: Data['roles'][number]) {
    setSaving(r.id);
    try {
      const perms = permissions.map((p) => ({ code: p.code, scope: value(r, p.code) })).filter((p): p is { code: string; scope: Scope } => p.scope !== '');
      await api(`/admin/roles/${r.id}/permissions`, { method: 'PUT', body: { permissions: perms } });
      setDraft((d) => { const n = { ...d }; delete n[r.id]; return n; });
      await qc.invalidateQueries({ queryKey: ['admin-roles'] }); toast.success(`Đã lưu quyền cho ${r.name}`);
    } catch (e) { toast.error(errorMessage(e)); } finally { setSaving(null); }
  }
  return (
    <>
      <h1 className="text-xl font-semibold">Ma trận phân quyền</h1>
      <p className="text-sm text-muted">Phạm vi: <b>Của mình</b> = nội dung do chính họ tạo · <b>Nhóm</b> = nhóm họ quản trị · <b>Phòng ban</b> = phòng ban (và phòng con) · <b>Tất cả</b>. Quyền hiệu lực của một người là hợp các phạm vi từ mọi vai trò của họ. Mọi thay đổi được ghi vào Audit Log.</p>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="border-b border-line"><tr><th className="sticky left-0 bg-card p-3 text-left">Quyền</th>{roles.map((r) => <th key={r.id} className="p-2 text-left"><span className="flex items-center gap-1">{r.locked && <Lock className="h-3 w-3" aria-label="Khóa" />}{r.name}</span><span className="block text-xs font-normal text-muted">{r.userCount} người</span></th>)}</tr></thead>
          <tbody>
            {permissions.map((p) => (
              <tr key={p.code} className="border-b border-line last:border-0">
                <td className="sticky left-0 bg-card p-3"><code className="text-xs">{p.code}</code><span className="block text-xs text-muted">{p.description}</span></td>
                {roles.map((r) => (
                  <td key={r.id} className="p-2">
                    <select aria-label={`${p.code} cho ${r.name}`} disabled={r.locked} value={value(r, p.code)} onChange={(e) => setDraft((d) => ({ ...d, [r.id]: { ...d[r.id], [p.code]: e.target.value as '' | Scope } }))} className="w-full rounded border border-line bg-card px-1 py-1 text-xs disabled:opacity-60">
                      {SCOPES.map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
                    </select>
                  </td>
                ))}
              </tr>
            ))}
            <tr><td className="sticky left-0 bg-card p-3 text-muted">Lưu thay đổi</td>{roles.map((r) => <td key={r.id} className="p-2">{r.locked ? <Badge>Cố định</Badge> : <Button size="sm" disabled={!dirty(r)} loading={saving === r.id} onClick={() => void save(r)}>Lưu</Button>}</td>)}</tr>
          </tbody>
        </table>
      </Card>
    </>
  );
}
