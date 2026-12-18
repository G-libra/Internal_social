'use client';
import { useQueryClient } from '@tanstack/react-query';
import { Calendar, MapPin, Users } from 'lucide-react';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { has } from '@/lib/perm';
import type { EventItem } from '@/lib/types';
import { Badge, Button, Card, Field, Input, Modal, Tabs, Textarea } from '@/components/ui';
import { InfiniteList, usePaged } from '@/hooks/use-paged';
import { useAuth } from '@/stores/auth';
import { toast } from '@/stores/ui';

const RSVP = [['GOING', 'Tham gia'], ['MAYBE', 'Có thể'], ['NOT_GOING', 'Không tham gia']] as const;

export default function Events() {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const [scope, setScope] = useState<'upcoming' | 'mine' | 'past'>('upcoming');
  const list = usePaged<EventItem>(['events', scope], '/events', { scope });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: '', description: '', startAt: '', endAt: '', location: '', capacity: '' });
  async function rsvp(id: string, status: string) {
    try { await api(`/events/${id}/rsvp`, { method: 'PUT', body: { status } }); await qc.invalidateQueries({ queryKey: ['events'] }); void qc.invalidateQueries({ queryKey: ['widget', 'events'] }); } catch (e) { toast.error(errorMessage(e)); }
  }
  async function create() {
    try { await api('/events', { body: { title: f.title, description: f.description || undefined, startAt: new Date(f.startAt).toISOString(), endAt: new Date(f.endAt).toISOString(), location: f.location || undefined, capacity: f.capacity ? Number(f.capacity) : undefined } }); toast.success('Đã tạo sự kiện'); setOpen(false); await qc.invalidateQueries({ queryKey: ['events'] }); }
    catch (e) { toast.error(errorMessage(e)); }
  }
  async function cancel(e: EventItem) {
    if (!window.confirm(`Hủy sự kiện "${e.title}"?`)) return;
    try { await api(`/events/${e.id}`, { method: 'PATCH', body: { isCancelled: true } }); await qc.invalidateQueries({ queryKey: ['events'] }); } catch (err) { toast.error(errorMessage(err)); }
  }
  return (
    <>
      <div className="flex items-center justify-between"><h1 className="text-xl font-semibold">Sự kiện</h1>{has(me, 'EVENT_MANAGE') && <Button onClick={() => setOpen(true)}>Tạo sự kiện</Button>}</div>
      <Tabs value={scope} onChange={setScope} items={[{ id: 'upcoming', label: 'Sắp diễn ra' }, { id: 'mine', label: 'Sự kiện của tôi' }, { id: 'past', label: 'Đã qua' }]} />
      <InfiniteList q={list} empty={{ title: 'Không có sự kiện nào' }} render={(e) => (
        <Card className="mb-3 space-y-2 p-4">
          <div className="flex items-start justify-between gap-2"><h2 className="text-lg font-semibold">{e.title}</h2>{e.isCancelled ? <Badge tone="danger">Đã hủy</Badge> : e.myRsvp && <Badge tone={e.myRsvp === 'GOING' ? 'ok' : 'muted'}>{RSVP.find((r) => r[0] === e.myRsvp)?.[1]}</Badge>}</div>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted"><span className="inline-flex items-center gap-1"><Calendar className="h-4 w-4" />{dateTime(e.startAt)} – {dateTime(e.endAt)}</span>{e.location && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" />{e.location}</span>}<span className="inline-flex items-center gap-1"><Users className="h-4 w-4" />{e.goingCount}{e.capacity ? `/${e.capacity}` : ''} tham gia</span></p>
          {e.description && <p className="whitespace-pre-wrap text-sm">{e.description}</p>}
          <p className="text-xs text-muted">Tổ chức bởi {e.organizer.fullName}</p>
          {!e.isCancelled && scope !== 'past' && <div className="flex flex-wrap gap-2">{RSVP.map(([v, l]) => <Button key={v} size="sm" variant={e.myRsvp === v ? 'primary' : 'secondary'} onClick={() => void rsvp(e.id, v)} aria-pressed={e.myRsvp === v}>{l}</Button>)}{e.can.manage && <Button size="sm" variant="ghost" className="text-danger" onClick={() => void cancel(e)}>Hủy sự kiện</Button>}</div>}
        </Card>
      )} />
      <Modal open={open} onClose={() => setOpen(false)} title="Tạo sự kiện">
        <div className="space-y-3">
          <Field label="Tên sự kiện"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Mô tả"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Bắt đầu"><Input type="datetime-local" value={f.startAt} onChange={(e) => setF({ ...f, startAt: e.target.value })} /></Field><Field label="Kết thúc"><Input type="datetime-local" value={f.endAt} onChange={(e) => setF({ ...f, endAt: e.target.value })} /></Field></div>
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Địa điểm"><Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field><Field label="Sức chứa (tùy chọn)"><Input type="number" min={1} value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} /></Field></div>
          <div className="flex justify-end"><Button disabled={f.title.trim().length < 3 || !f.startAt || !f.endAt} onClick={() => void create()}>Tạo</Button></div>
        </div>
      </Modal>
    </>
  );
}
