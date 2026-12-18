'use client';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import type { Comment, Paged, Post } from '@/lib/types';
import { Avatar, Button, Textarea } from '@/components/ui';
import { InfiniteList, usePaged } from '@/hooks/use-paged';
import { toast } from '@/stores/ui';
import { patchPost } from './cache';
import { ReportDialog } from './report-dialog';
import Link from 'next/link';

function CommentForm({ postId, parentId, onDone, initial, commentId, autoFocus }: { postId: string; parentId?: string; onDone: () => void; initial?: string; commentId?: string; autoFocus?: boolean }) {
  const qc = useQueryClient();
  const [text, setText] = useState(initial ?? '');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    try {
      if (commentId) await api(`/comments/${commentId}`, { method: 'PATCH', body: { content: text } });
      else { await api(`/posts/${postId}/comments`, { body: { content: text, parentId } }); patchPost(qc, postId, (p) => ({ commentCount: p.commentCount + 1 })); }
      setText('');
      await qc.invalidateQueries({ queryKey: ['comments', postId] });
      onDone();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }
  return (
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void send(); }}>
      <Textarea autoFocus={autoFocus} rows={1} value={text} onChange={(e) => setText(e.target.value)} maxLength={5000} placeholder={parentId ? 'Viết phản hồi…' : 'Viết bình luận…'} aria-label="Nội dung bình luận"
        className="min-h-[38px] resize-none py-1.5" onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (text.trim()) void send(); } }} />
      <Button type="submit" size="sm" loading={busy} disabled={!text.trim()}>{commentId ? 'Lưu' : 'Gửi'}</Button>
    </form>
  );
}

function CommentItem({ c, postId }: { c: Comment; postId: string }) {
  const qc = useQueryClient();
  const [replying, setReplying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [more, setMore] = useState<Comment[]>([]);
  const [reporting, setReporting] = useState(false);
  const [liked, setLiked] = useState<{ on: boolean; n: number }>({ on: c.myReaction !== null, n: c.reactionCount });
  const base = c.replies ?? [];
  const shown = [...base, ...more.filter((m) => !base.some((b) => b.id === m.id))];
  const remaining = Math.max(0, c.replyCount - shown.length);

  async function toggleLike() {
    const next = !liked.on;
    setLiked({ on: next, n: liked.n + (next ? 1 : -1) });
    try { await (next ? api(`/comments/${c.id}/reaction`, { method: 'PUT', body: { type: 'LIKE' } }) : api(`/comments/${c.id}/reaction`, { method: 'DELETE' })); }
    catch (e) { setLiked({ on: !next, n: liked.n }); toast.error(errorMessage(e)); }
  }
  async function loadMore() {
    const last = shown[shown.length - 1];
    const r = await api<Paged<Comment>>(`/comments/${c.id}/replies`, { query: { limit: 10, cursor: last?.id } });
    setMore([...more, ...r.items]);
  }
  async function remove() {
    if (!window.confirm('Xóa bình luận này?')) return;
    try { await api(`/comments/${c.id}`, { method: 'DELETE' }); patchPost(qc, postId, (p) => ({ commentCount: Math.max(0, p.commentCount - 1) })); await qc.invalidateQueries({ queryKey: ['comments', postId] }); }
    catch (e) { toast.error(errorMessage(e)); }
  }

  if (c.deleted) return <p className="py-1 text-sm italic text-muted">Bình luận đã bị xóa</p>;
  return (
    <div className="flex gap-2">
      <Link href={`/profile/${c.author!.id}`}><Avatar name={c.author!.fullName} src={c.author!.avatarUrl} size={32} /></Link>
      <div className="min-w-0 flex-1">
        {editing ? <CommentForm postId={postId} commentId={c.id} initial={c.content ?? ''} onDone={() => setEditing(false)} autoFocus /> : (
          <div className="inline-block max-w-full rounded-2xl bg-subtle px-3 py-1.5">
            <Link href={`/profile/${c.author!.id}`} className="text-sm font-semibold hover:underline">{c.author!.fullName}</Link>
            <p className="whitespace-pre-wrap break-words text-sm">{c.content}</p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 px-2 text-xs text-muted">
          <button onClick={() => void toggleLike()} className={liked.on ? 'font-semibold text-primary' : 'hover:underline'} aria-pressed={liked.on}>Thích{liked.n > 0 && ` (${liked.n})`}</button>
          <button onClick={() => setReplying(!replying)} className="hover:underline">Phản hồi</button>
          <span>{timeAgo(c.createdAt)}{c.editedAt && ' · đã sửa'}</span>
          {c.can.edit && <button onClick={() => setEditing(true)} className="hover:underline">Sửa</button>}
          {c.can.delete && <button onClick={() => void remove()} className="hover:underline">Xóa</button>}
          {!c.can.edit && <button onClick={() => setReporting(true)} className="hover:underline">Báo cáo</button>}
        </div>
        {(shown.length > 0 || replying) && (
          <div className="mt-2 space-y-2 border-l-2 border-line pl-3">
            {shown.map((r) => <CommentItem key={r.id} c={r} postId={postId} />)}
            {remaining > 0 && <button onClick={() => void loadMore()} className="text-xs font-medium text-primary hover:underline">Xem thêm {remaining} phản hồi</button>}
            {replying && <CommentForm postId={postId} parentId={c.id} autoFocus onDone={() => { setReplying(false); setMore([]); }} />}
          </div>
        )}
      </div>
      <ReportDialog target={reporting ? { type: 'COMMENT', id: c.id } : null} onClose={() => setReporting(false)} />
    </div>
  );
}

export function CommentSection({ post }: { post: Post }) {
  const q = usePaged<Comment>(['comments', post.id], `/posts/${post.id}/comments`, { limit: 10 });
  return (
    <div className="space-y-3 border-t border-line px-4 py-3">
      <InfiniteList q={q} skeleton={2} empty={{ title: 'Chưa có bình luận', hint: post.commentsDisabled ? undefined : 'Hãy là người đầu tiên bình luận.' }} render={(c) => <CommentItem c={c} postId={post.id} />} />
      {post.commentsDisabled ? <p className="text-center text-sm text-muted">Bình luận đã bị tắt cho bài viết này.</p> : <CommentForm postId={post.id} onDone={() => undefined} />}
    </div>
  );
}
