'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { Button, Card, ErrorState, Input, Skeleton } from '@/components/ui';
import { toast } from '@/stores/ui';

interface Setting { key: string; value: unknown; description: string | null; updatedAt: string }

export default function SystemSettings() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin-settings'], queryFn: () => api<Setting[]>('/admin/settings') });
  const [draft, setDraft] = useState<Record<string, string>>({});
  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />;
  async function save(s: Setting) {
    try {
      const raw = draft[s.key];
      const value = typeof s.value === 'number' ? Number(raw) : typeof s.value === 'boolean' ? raw === 'true' : JSON.parse(raw);
      await api('/admin/settings', { method: 'PATCH', body: { key: s.key, value } });
      setDraft((d) => { const n = { ...d }; delete n[s.key]; return n; });
      await qc.invalidateQueries({ queryKey: ['admin-settings'] }); toast.success('Đã lưu cấu hình');
    } catch (e) { toast.error(e instanceof SyntaxError ? 'Giá trị JSON không hợp lệ' : errorMessage(e)); }
  }
  return (
    <>
      <h1 className="text-xl font-semibold">Cấu hình hệ thống</h1>
      <p className="text-sm text-muted">Chỉ chứa cấu hình không bí mật. Khóa bí mật (JWT, SMTP, storage) nằm trong biến môi trường. Mọi thay đổi được ghi vào Audit Log.</p>
      <Card className="divide-y divide-line">
        {q.data.map((s) => {
          const cur = draft[s.key] ?? (typeof s.value === 'object' ? JSON.stringify(s.value) : String(s.value));
          return (
            <div key={s.key} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
              <div className="sm:w-1/3"><code className="text-xs">{s.key}</code><p className="text-xs text-muted">{s.description}</p></div>
              <Input value={cur} onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value })} aria-label={s.key} className="flex-1" />
              <Button size="sm" disabled={draft[s.key] === undefined} onClick={() => void save(s)}>Lưu</Button>
            </div>
          );
        })}
      </Card>
    </>
  );
}
