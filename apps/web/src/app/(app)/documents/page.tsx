'use client';
import { useQueryClient } from '@tanstack/react-query';
import { Download, Eye, FileText, History } from 'lucide-react';
import { useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { bytes, dateOnly } from '@/lib/format';
import { has } from '@/lib/perm';
import type { DocItem } from '@/lib/types';
import { Badge, Button, Card, Field, Input, Modal, Select, Tabs, Textarea } from '@/components/ui';
import { useDebounced } from '@/components/user-picker';
import { InfiniteList, usePaged } from '@/hooks/use-paged';
import { useAuth } from '@/stores/auth';
import { toast } from '@/stores/ui';

const CATS = [['', 'Tất cả'], ['REGULATION', 'Quy định'], ['PROCEDURE', 'Quy trình'], ['FORM', 'Biểu mẫu'], ['GUIDE', 'Hướng dẫn'], ['TRAINING', 'Đào tạo']] as const;

export default function Documents() {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const [cat, setCat] = useState<string>('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim());
  const list = usePaged<DocItem>(['documents', cat, dq], '/documents', { category: cat || undefined, q: dq || undefined });
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<DocItem | null>(null);
  const [f, setF] = useState({ title: '', description: '', category: 'GUIDE', visibility: 'INTERNAL' });
  const file = useRef<HTMLInputElement>(null);
  const verFile = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const go = async (id: string, kind: 'download' | 'preview') => {
    try { const r = await api<{ url: string }>(`/documents/${id}/${kind}`); window.open(r.url, '_blank', 'noopener,noreferrer'); } catch (e) { toast.error(errorMessage(e)); }
  };
  async function upload() {
    const fl = file.current?.files?.[0];
    if (!fl) return toast.error('Chưa chọn tệp');
    setBusy(true);
    try { const form = new FormData(); Object.entries(f).forEach(([k, v]) => v && form.append(k, v)); form.append('file', fl); await api('/documents', { form }); toast.success('Đã tải tài liệu lên'); setOpen(false); await qc.invalidateQueries({ queryKey: ['documents'] }); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }
  async function newVersion(d: DocItem) {
    const fl = verFile.current?.files?.[0];
    if (!fl) return;
    try { const form = new FormData(); form.append('file', fl); form.append('changeNote', 'Cập nhật phiên bản'); const r = await api<DocItem>(`/documents/${d.id}/versions`, { form }); setVersions(r); await qc.invalidateQueries({ queryKey: ['documents'] }); toast.success('Đã thêm phiên bản mới'); }
    catch (e) { toast.error(errorMessage(e)); } finally { if (verFile.current) verFile.current.value = ''; }
  }
  async function showVersions(d: DocItem) { try { setVersions(await api<DocItem>(`/documents/${d.id}`)); } catch (e) { toast.error(errorMessage(e)); } }
  return (
    <>
      <div className="flex items-center justify-between"><h1 className="text-xl font-semibold">Tài liệu nội bộ</h1>{has(me, 'DOCUMENT_MANAGE') && <Button onClick={() => setOpen(true)}>Tải lên</Button>}</div>
      <Tabs value={cat} onChange={setCat} items={CATS.map(([id, label]) => ({ id, label }))} />
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tài liệu…" aria-label="Tìm tài liệu" />
      <InfiniteList q={list} empty={{ title: 'Chưa có tài liệu' }} render={(d) => (
        <Card className="mb-3 flex flex-wrap items-center gap-3 p-4">
          <FileText className="h-8 w-8 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0 flex-1"><p className="truncate font-medium">{d.title}</p><p className="text-xs text-muted">{CATS.find((c) => c[0] === d.category)?.[1]} · v{d.currentVersion} · {d.file && bytes(d.file.sizeBytes)} · {dateOnly(d.createdAt)} · {d.uploadedBy.fullName} · {d.downloadCount} lượt tải</p></div>
          {d.file?.previewable && <Button size="sm" variant="secondary" onClick={() => void go(d.id, 'preview')}><Eye className="h-4 w-4" />Xem</Button>}
          <Button size="sm" onClick={() => void go(d.id, 'download')}><Download className="h-4 w-4" />Tải</Button>
          <Button size="sm" variant="ghost" onClick={() => void showVersions(d)} aria-label="Lịch sử phiên bản"><History className="h-4 w-4" /></Button>
        </Card>
      )} />
      <Modal open={open} onClose={() => setOpen(false)} title="Tải tài liệu lên">
        <div className="space-y-3">
          <Field label="Tiêu đề"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Mô tả"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Danh mục"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.slice(1).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field><Field label="Quyền xem"><Select value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value })}><option value="INTERNAL">Toàn công ty</option><option value="DEPARTMENT">Phòng ban của tôi</option></Select></Field></div>
          <input ref={file} type="file" accept=".pdf,.docx,.xlsx,.pptx,.jpg,.jpeg,.png,.zip" aria-label="Tệp" className="text-sm" />
          <div className="flex justify-end"><Button loading={busy} disabled={f.title.trim().length < 3} onClick={() => void upload()}>Tải lên</Button></div>
        </div>
      </Modal>
      <Modal open={!!versions} onClose={() => setVersions(null)} title={`Phiên bản: ${versions?.title ?? ''}`}>
        <ul className="space-y-2">{versions?.versions?.map((v) => <li key={v.version} className="flex items-center gap-2 text-sm"><Badge tone="primary">v{v.version}</Badge><span className="flex-1">{v.fileName}<span className="block text-xs text-muted">{dateOnly(v.createdAt)} · {v.uploadedBy.fullName} · {v.changeNote}</span></span><Button size="sm" variant="secondary" onClick={() => void api<{ url: string }>(`/documents/${versions.id}/download`, { query: { version: v.version } }).then((r) => window.open(r.url, '_blank', 'noopener,noreferrer'))}>Tải</Button></li>)}</ul>
        {versions?.can.manage && <div className="mt-4 flex items-center gap-2 border-t border-line pt-3"><input ref={verFile} type="file" aria-label="Phiên bản mới" className="text-sm" /><Button size="sm" onClick={() => void newVersion(versions)}>Thêm phiên bản</Button></div>}
      </Modal>
    </>
  );
}
