'use client';
import { useQueryClient } from '@tanstack/react-query';
import { Pin, Star } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { has } from '@/lib/perm';
import { dateOnly } from '@/lib/format';
import type { NewsItem } from '@/lib/types';
import { Badge, Button, Card, Field, Input, Modal, Select, Tabs, Textarea } from '@/components/ui';
import { InfiniteList, usePaged } from '@/hooks/use-paged';
import { RichEditor } from '@/features/posts/rich-editor';
import { useAuth } from '@/stores/auth';
import { toast } from '@/stores/ui';

const TYPES: Record<string, string> = { ANNOUNCEMENT: 'Thông báo', NEWS: 'Tin tức', POLICY: 'Chính sách', INTERNAL_INFO: 'Thông tin nội bộ' };

export default function News() {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const canPublish = has(me, 'NEWS_PUBLISH');
  const [tab, setTab] = useState<'all' | 'featured' | 'manage'>('all');
  const list = usePaged<NewsItem>(['news', tab], tab === 'manage' ? '/news/manage' : '/news', { featured: tab === 'featured' ? true : undefined });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ type: 'NEWS', title: '', summary: '', content: '', status: 'PUBLISHED', publishAt: '', expiresAt: '', isFeatured: false, isPinned: false });
  const [empty, setEmpty] = useState(true);
  async function save() {
    try {
      await api('/news', { body: { ...f, summary: f.summary || undefined, publishAt: f.status === 'SCHEDULED' && f.publishAt ? new Date(f.publishAt).toISOString() : undefined, expiresAt: f.expiresAt ? new Date(f.expiresAt).toISOString() : undefined } });
      toast.success('Đã lưu tin'); setOpen(false); await qc.invalidateQueries({ queryKey: ['news'] });
    } catch (e) { toast.error(errorMessage(e)); }
  }
  return (
    <>
      <div className="flex items-center justify-between"><h1 className="text-xl font-semibold">Tin tức & thông báo</h1>{canPublish && <Button onClick={() => setOpen(true)}>Đăng tin</Button>}</div>
      <Tabs value={tab} onChange={setTab} items={[{ id: 'all', label: 'Mới nhất' }, { id: 'featured', label: 'Nổi bật' }, ...(canPublish ? [{ id: 'manage' as const, label: 'Quản lý' }] : [])]} />
      <div className="space-y-3">
        <InfiniteList q={list} empty={{ title: 'Chưa có tin nào' }} render={(n) => (
          <Card className="mb-3 p-4">
            <div className="mb-1 flex flex-wrap items-center gap-2"><Badge tone="primary">{TYPES[n.type]}</Badge>{n.isPinned && <Badge tone="warn"><Pin className="mr-1 h-3 w-3" />Ghim</Badge>}{n.isFeatured && <Badge tone="ok"><Star className="mr-1 h-3 w-3" />Nổi bật</Badge>}{n.status !== 'PUBLISHED' && <Badge tone="warn">{n.status}</Badge>}</div>
            <Link href={`/news/${n.id}`} className="text-lg font-semibold hover:underline">{n.title}</Link>
            <p className="text-sm text-muted">{n.summary}</p>
            <p className="mt-1 text-xs text-muted">{n.author.fullName} · {n.publishedAt ? dateOnly(n.publishedAt) : 'chưa xuất bản'} · {n.viewCount} lượt xem</p>
          </Card>
        )} />
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Đăng tin mới" wide>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Loại"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field><Field label="Trạng thái"><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="PUBLISHED">Đăng ngay</option><option value="SCHEDULED">Hẹn giờ</option><option value="DRAFT">Bản nháp</option></Select></Field></div>
          <Field label="Tiêu đề"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={300} /></Field>
          <Field label="Tóm tắt"><Textarea rows={2} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} maxLength={1000} /></Field>
          <RichEditor placeholder="Nội dung…" onChange={(h, e) => { setF((p) => ({ ...p, content: h })); setEmpty(e); }} />
          <div className="grid gap-3 sm:grid-cols-2">{f.status === 'SCHEDULED' && <Field label="Xuất bản lúc"><Input type="datetime-local" value={f.publishAt} onChange={(e) => setF({ ...f, publishAt: e.target.value })} /></Field>}<Field label="Hết hạn lúc (tùy chọn)"><Input type="datetime-local" value={f.expiresAt} onChange={(e) => setF({ ...f, expiresAt: e.target.value })} /></Field></div>
          <div className="flex gap-4 text-sm"><label className="flex gap-2"><input type="checkbox" checked={f.isFeatured} onChange={(e) => setF({ ...f, isFeatured: e.target.checked })} />Nổi bật</label><label className="flex gap-2"><input type="checkbox" checked={f.isPinned} onChange={(e) => setF({ ...f, isPinned: e.target.checked })} />Ghim</label></div>
          <div className="flex justify-end"><Button disabled={f.title.trim().length < 3 || empty || (f.status === 'SCHEDULED' && !f.publishAt)} onClick={() => void save()}>Lưu</Button></div>
        </div>
      </Modal>
    </>
  );
}
