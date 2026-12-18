'use client';
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { ArrowLeft, Check, CheckCheck, Paperclip, Plus, Send } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { bytes, timeAgo } from '@/lib/format';
import { cn } from '@/lib/cn';
import { getSocket } from '@/lib/socket';
import type { Brief, Conversation, Message, Paged } from '@/lib/types';
import { Avatar, Button, Card, EmptyState, Field, Input, Modal, Skeleton, Spinner } from '@/components/ui';
import { UserPicker } from '@/components/user-picker';
import { useAuth } from '@/stores/auth';
import { toast, useUi } from '@/stores/ui';

function NewChat({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const qc = useQueryClient();
  const [people, setPeople] = useState<Brief[]>([]);
  const [name, setName] = useState('');
  const group = people.length > 1;
  async function create() {
    try {
      const c = await api<Conversation>('/conversations', { body: { type: group ? 'GROUP' : 'DIRECT', memberIds: people.map((p) => p.id), name: group ? name : undefined } });
      await qc.invalidateQueries({ queryKey: ['conversations'] }); setPeople([]); setName(''); onCreated(c.id);
    } catch (e) { toast.error(errorMessage(e)); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Cuộc trò chuyện mới">
      <div className="space-y-3">
        <UserPicker value={people} onChange={setPeople} />
        {group && <Field label="Tên nhóm chat"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={160} /></Field>}
        <div className="flex justify-end"><Button disabled={!people.length || (group && name.trim().length < 2)} onClick={() => void create()}>Bắt đầu</Button></div>
      </div>
    </Modal>
  );
}

function Thread({ conv, onBack }: { conv: Conversation; onBack: () => void }) {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user)!;
  const online = useUi((s) => s.online);
  const typing = useUi((s) => s.typing[conv.id]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const lastTyping = useRef(0);
  const q = useInfiniteQuery<Paged<Message>, Error, InfiniteData<Paged<Message>>, unknown[], string | undefined>({
    queryKey: ['messages', conv.id], initialPageParam: undefined,
    queryFn: ({ pageParam }) => api<Paged<Message>>(`/conversations/${conv.id}/messages`, { query: { limit: 30, cursor: pageParam } }),
    getNextPageParam: (l) => l.pageInfo.nextCursor ?? undefined,
  });
  const messages = useMemo(() => (q.data?.pages.flatMap((p) => p.items) ?? []).slice().reverse(), [q.data]);
  const last = messages[messages.length - 1];
  const others = conv.members.filter((m) => m.id !== me.id);
  const seenBy = last && last.sender.id === me.id ? others.filter((o) => o.lastReadAt && new Date(o.lastReadAt) >= new Date(last.createdAt)) : [];
  const typers = Object.entries(typing ?? {}).filter(([u, exp]) => u !== me.id && exp > Date.now()).map(([u]) => conv.members.find((m) => m.id === u)?.fullName).filter(Boolean);

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [last?.id]);
  useEffect(() => { // opening the conversation marks it as read
    if (conv.unreadCount > 0 || (last && last.sender.id !== me.id)) void api(`/conversations/${conv.id}/read`, { body: {} }).then(() => { void qc.invalidateQueries({ queryKey: ['conversations'] }); void qc.invalidateQueries({ queryKey: ['unread'] }); }).catch(() => undefined);
  }, [conv.id, last?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const onType = (v: string) => {
    setText(v);
    const now = Date.now();
    if (v && now - lastTyping.current > 2500) { lastTyping.current = now; getSocket()?.emit('typing:start', { conversationId: conv.id }); }
    if (!v) getSocket()?.emit('typing:stop', { conversationId: conv.id });
  };
  async function send(keys?: string[]) {
    if (!text.trim() && !keys?.length) return;
    setSending(true);
    try { await api(`/conversations/${conv.id}/messages`, { body: { content: text || undefined, attachmentKeys: keys } }); setText(''); getSocket()?.emit('typing:stop', { conversationId: conv.id }); await qc.invalidateQueries({ queryKey: ['messages', conv.id] }); await qc.invalidateQueries({ queryKey: ['conversations'] }); }
    catch (e) { toast.error(errorMessage(e)); } finally { setSending(false); }
  }
  async function upload(f?: File | null) {
    if (!f) return;
    setUploading(true);
    try { const form = new FormData(); form.append('file', f); const u = await api<{ storageKey: string }>('/uploads', { form }); await send([u.storageKey]); }
    catch (e) { toast.error(errorMessage(e)); } finally { setUploading(false); if (file.current) file.current.value = ''; }
  }
  const direct = conv.type === 'DIRECT' ? others[0] : undefined;
  return (
    <Card className="flex h-[calc(100vh-7.5rem)] flex-col md:h-[calc(100vh-6.5rem)]">
      <div className="flex items-center gap-3 border-b border-line p-3">
        <button className="md:hidden" onClick={onBack} aria-label="Quay lại"><ArrowLeft className="h-5 w-5" /></button>
        <Avatar name={conv.name ?? ''} src={conv.avatarUrl} online={direct ? online.has(direct.id) : undefined} />
        <div><p className="font-semibold">{conv.name}</p><p className="text-xs text-muted">{conv.type === 'GROUP' ? `${conv.members.length} thành viên` : direct && online.has(direct.id) ? 'Đang hoạt động' : 'Ngoại tuyến'}</p></div>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-3" aria-live="polite">
        {q.hasNextPage && <Button variant="ghost" size="sm" className="mx-auto flex" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>Tải tin nhắn cũ hơn</Button>}
        {q.isPending && <Spinner />}
        {q.isError && <p className="text-center text-sm text-danger">{errorMessage(q.error)}</p>}
        {!q.isPending && messages.length === 0 && <EmptyState title="Chưa có tin nhắn" hint="Hãy gửi lời chào đầu tiên." />}
        {messages.map((m) => {
          const mine = m.sender.id === me.id;
          if (m.type === 'SYSTEM') return <p key={m.id} className="text-center text-xs text-muted">{m.content}</p>;
          return (
            <div key={m.id} className={cn('flex gap-2', mine && 'flex-row-reverse')}>
              {!mine && <Avatar name={m.sender.fullName} src={m.sender.avatarUrl} size={28} />}
              <div className={cn('max-w-[75%] rounded-2xl px-3 py-1.5 text-sm', mine ? 'bg-primary text-primary-fg' : 'bg-subtle')}>
                {!mine && conv.type === 'GROUP' && <p className="text-xs font-semibold">{m.sender.fullName}</p>}
                {m.deleted ? <i className="opacity-70">Tin nhắn đã bị thu hồi</i> : <>
                  {m.attachments.map((a) => a.mimeType.startsWith('image/') && a.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <a key={a.id} href={a.url} target="_blank" rel="noopener noreferrer"><img src={a.url} alt={a.fileName} className="mb-1 max-h-60 rounded-lg" loading="lazy" /></a>
                  ) : a.mimeType.startsWith('audio/') && a.url ? <audio key={a.id} src={a.url} controls className="max-w-full" /> : (
                    <a key={a.id} href={a.url ?? '#'} target="_blank" rel="noopener noreferrer" className="mb-1 block underline">📎 {a.fileName} ({bytes(a.sizeBytes)})</a>
                  ))}
                  {m.content && <p className="whitespace-pre-wrap break-words">{m.content}</p>}
                </>}
                <p className={cn('mt-0.5 text-[10px]', mine ? 'text-primary-fg/70' : 'text-muted')}>{timeAgo(m.createdAt)}</p>
              </div>
            </div>
          );
        })}
        {seenBy.length > 0 && <p className="flex items-center justify-end gap-1 text-xs text-muted"><CheckCheck className="h-3.5 w-3.5 text-primary" />Đã xem</p>}
        {seenBy.length === 0 && last?.sender.id === me.id && <p className="flex items-center justify-end gap-1 text-xs text-muted"><Check className="h-3.5 w-3.5" />Đã gửi</p>}
        {typers.length > 0 && <p className="text-xs italic text-muted">{typers.join(', ')} đang nhập…</p>}
        <div ref={bottom} />
      </div>
      <form className="flex items-center gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <input ref={file} type="file" hidden accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.docx,.xlsx,.pptx,.zip,.mp3,.ogg,.webm" onChange={(e) => void upload(e.target.files?.[0])} />
        <Button type="button" variant="ghost" loading={uploading} onClick={() => file.current?.click()} aria-label="Đính kèm tệp"><Paperclip className="h-5 w-5" /></Button>
        <Input value={text} onChange={(e) => onType(e.target.value)} placeholder="Nhập tin nhắn…" aria-label="Tin nhắn" maxLength={5000} autoComplete="off" />
        <Button type="submit" loading={sending} disabled={!text.trim()} aria-label="Gửi"><Send className="h-4 w-4" /></Button>
      </form>
    </Card>
  );
}

function Inner() {
  const params = useSearchParams();
  const [active, setActive] = useState<string | null>(params.get('c'));
  const [creating, setCreating] = useState(false);
  const q = useQuery({ queryKey: ['conversations'], queryFn: () => api<Conversation[]>('/conversations') });
  const conv = q.data?.find((c) => c.id === active);
  return (
    <>
      <div className="grid gap-4 md:grid-cols-[320px_minmax(0,1fr)]">
        <Card className={cn('flex-col md:flex', active ? 'hidden' : 'flex')}>
          <div className="flex items-center justify-between border-b border-line p-3"><h1 className="font-semibold">Tin nhắn</h1><Button size="sm" onClick={() => setCreating(true)}><Plus className="h-4 w-4" />Mới</Button></div>
          <ul className="max-h-[calc(100vh-10rem)] overflow-y-auto">
            {q.isPending && <li className="space-y-2 p-3"><Skeleton className="h-12" /><Skeleton className="h-12" /></li>}
            {q.data?.length === 0 && <li><EmptyState title="Chưa có cuộc trò chuyện" /></li>}
            {q.data?.map((c) => (
              <li key={c.id}>
                <button onClick={() => setActive(c.id)} className={cn('flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-subtle', active === c.id && 'bg-primary/10')}>
                  <Avatar name={c.name ?? ''} src={c.avatarUrl} />
                  <span className="min-w-0 flex-1"><span className={cn('block truncate text-sm', c.unreadCount ? 'font-semibold' : 'font-medium')}>{c.name}</span><span className="block truncate text-xs text-muted">{c.lastMessagePreview ?? 'Chưa có tin nhắn'}</span></span>
                  {c.unreadCount > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-fg">{c.unreadCount}</span>}
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <div className={cn(active ? 'block' : 'hidden md:block')}>
          {conv ? <Thread key={conv.id} conv={conv} onBack={() => setActive(null)} /> : <Card className="hidden md:block"><EmptyState title="Chọn một cuộc trò chuyện" hint="Hoặc bắt đầu cuộc trò chuyện mới." /></Card>}
        </div>
      </div>
      <NewChat open={creating} onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); setActive(id); }} />
    </>
  );
}
export default function Messages() { return <Suspense><Inner /></Suspense>; }
