'use client';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { dateTime } from '@/lib/format';
import type { Brief } from '@/lib/types';
import { Badge, Button, Card, Modal, Select, Skeleton, Textarea, EmptyState, ErrorState } from '@/components/ui';
import { toast } from '@/stores/ui';

interface Report {
  id: string; targetType: 'POST' | 'COMMENT' | 'USER'; targetId: string; reason: string; details: string | null; status: string; actionTaken: string | null;
  resolutionNote: string | null; createdAt: string; reporter: Brief; resolvedBy: Brief | null; assignee: Brief | null;
  target: { kind: string; snippet?: string; title?: string | null; status?: string; deleted?: boolean; author?: Brief; user?: Brief } | null;
}
const REASON: Record<string, string> = { SPAM: 'Spam', INAPPROPRIATE: 'Không phù hợp', HARASSMENT: 'Quấy rối', MISINFORMATION: 'Thông tin sai', POLICY_VIOLATION: 'Vi phạm chính sách', OTHER: 'Khác' };
const ACTIONS = [['APPROVE', 'Bỏ qua (không vi phạm)'], ['WARN', 'Cảnh cáo người đăng'], ['HIDE', 'Ẩn nội dung'], ['DELETE', 'Xóa nội dung'], ['SUSPEND', 'Đình chỉ tài khoản']] as const;
const TONE = { OPEN: 'danger', IN_REVIEW: 'warn', RESOLVED: 'ok', DISMISSED: 'muted' } as const;

export default function Moderation() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('OPEN');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['reports', status, type, page], queryFn: () => api<{ items: Report[]; total: number; pageSize: number }>('/reports', { query: { status: status || undefined, targetType: type || undefined, page, pageSize: 15 } }), placeholderData: (p) => p });
  const [sel, setSel] = useState<Report | null>(null);
  const [action, setAction] = useState('WARN');
  const [note, setNote] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['reports'] });
  async function resolve() {
    try { await api(`/reports/${sel!.id}/resolve`, { method: 'PATCH', body: { action, note: note || undefined } }); toast.success('Đã xử lý báo cáo'); setSel(null); setNote(''); await refresh(); } catch (e) { toast.error(errorMessage(e)); }
  }
  async function take(r: Report) { try { setSel(await api<Report>(`/reports/${r.id}/assign`, { method: 'PATCH', body: {} })); await refresh(); } catch (e) { toast.error(errorMessage(e)); } }
  return (
    <>
      <h1 className="text-xl font-semibold">Hàng đợi kiểm duyệt</h1>
      <div className="flex gap-2"><Select aria-label="Trạng thái" className="w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Mọi trạng thái</option><option value="OPEN">Chờ xử lý</option><option value="IN_REVIEW">Đang xem xét</option><option value="RESOLVED">Đã xử lý</option><option value="DISMISSED">Đã bỏ qua</option></Select>
        <Select aria-label="Loại" className="w-auto" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}><option value="">Mọi loại</option><option value="POST">Bài viết</option><option value="COMMENT">Bình luận</option><option value="USER">Người dùng</option></Select></div>
      {q.isPending && <Skeleton className="h-40" />}
      {q.isError && <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />}
      {q.data?.items.length === 0 && <EmptyState title="Không có báo cáo nào" />}
      <div className="space-y-2">
        {q.data?.items.map((r) => (
          <Card key={r.id} className="flex flex-wrap items-center gap-3 p-3">
            <Badge tone={TONE[r.status as keyof typeof TONE]}>{r.status}</Badge><Badge>{r.targetType}</Badge><Badge tone="warn">{REASON[r.reason]}</Badge>
            <p className="min-w-0 flex-1 truncate text-sm">{r.target?.snippet ?? r.target?.user?.fullName ?? '(nội dung không còn)'}</p>
            <span className="text-xs text-muted">{r.reporter.fullName} · {dateTime(r.createdAt)}</span>
            <Button size="sm" variant="secondary" onClick={() => setSel(r)}>Xem</Button>
          </Card>
        ))}
      </div>
      {q.data && <div className="flex justify-between text-sm text-muted"><span>{q.data.total} báo cáo</span><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</Button><Button size="sm" variant="secondary" disabled={page * q.data.pageSize >= q.data.total} onClick={() => setPage(page + 1)}>Sau</Button></div></div>}
      <Modal drawer open={!!sel} onClose={() => setSel(null)} title="Chi tiết báo cáo">
        {sel && (
          <div className="space-y-3 text-sm">
            <p><b>Lý do:</b> {REASON[sel.reason]}{sel.details && ` — ${sel.details}`}</p>
            <p><b>Người báo cáo:</b> {sel.reporter.fullName}</p>
            <Card className="space-y-1 bg-subtle p-3"><p className="text-xs text-muted">Nội dung bị báo cáo · tác giả: {sel.target?.author?.fullName ?? sel.target?.user?.fullName}{sel.target?.deleted && ' · đã xóa'}</p>{sel.target?.title && <p className="font-semibold">{sel.target.title}</p>}<p className="whitespace-pre-wrap">{sel.target?.snippet ?? '(không có)'}</p></Card>
            {sel.status === 'OPEN' && <Button variant="secondary" onClick={() => void take(sel)}>Nhận xử lý</Button>}
            {sel.status === 'RESOLVED' || sel.status === 'DISMISSED' ? <p>Đã xử lý bởi <b>{sel.resolvedBy?.fullName}</b>: {sel.actionTaken}{sel.resolutionNote && ` — ${sel.resolutionNote}`}</p> : (
              <div className="space-y-2 border-t border-line pt-3">
                <Select aria-label="Hành động" value={action} onChange={(e) => setAction(e.target.value)}>{ACTIONS.filter(([a]) => sel.targetType !== 'USER' || (a !== 'HIDE' && a !== 'DELETE')).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú xử lý (lưu vào nhật ký)" maxLength={2000} />
                <Button variant={action === 'APPROVE' ? 'primary' : 'danger'} onClick={() => window.confirm('Xác nhận thực hiện hành động này?') && void resolve()}>Xác nhận</Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
