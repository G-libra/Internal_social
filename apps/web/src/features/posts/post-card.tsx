'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Building2, FileText, Globe, Lock, MessageCircle, MoreHorizontal, Pin, Share2, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { bytes, timeAgo } from '@/lib/format';
import type { Media, Post, ReactionType } from '@/lib/types';
import { Avatar, Badge, Button, Card, Modal } from '@/components/ui';
import { SafeHtml } from '@/components/ui/safe-html';
import { toast } from '@/stores/ui';
import { patchPost, reactionOf, REACTIONS, removePost } from './cache';
import { CommentSection } from './comments';
import { PostComposer } from './composer';
import { ReportDialog } from './report-dialog';
import { useAuth } from '@/stores/auth';
import type { Paged } from '@/lib/types';

const VIS = { INTERNAL: [Globe, 'Toàn công ty'], DEPARTMENT: [Building2, 'Phòng ban'], GROUP: [Users, 'Nhóm'], CUSTOM: [Lock, 'Giới hạn'] } as const;

function MediaGrid({ media }: { media: Media[] }) {
  const images = media.filter((m) => m.type === 'IMAGE' && m.url);
  const videos = media.filter((m) => m.type === 'VIDEO' && m.url);
  const others = media.filter((m) => m.type === 'FILE' || m.type === 'LINK');
  return (
    <div className="space-y-2 px-4 pb-2">
      {images.length > 0 && (
        <div className={images.length === 1 ? '' : 'grid grid-cols-2 gap-1'}>
          {images.slice(0, 4).map((m, i) => (
            <a key={m.id} href={m.url!} target="_blank" rel="noopener noreferrer" className="relative block overflow-hidden rounded-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.url!} alt={m.fileName ?? 'Ảnh đính kèm'} loading="lazy" decoding="async" className={images.length === 1 ? 'max-h-[28rem] w-full object-cover' : 'aspect-square w-full object-cover'} />
              {i === 3 && images.length > 4 && <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-2xl font-semibold text-white">+{images.length - 4}</span>}
            </a>
          ))}
        </div>
      )}
      {videos.map((m) => <video key={m.id} src={m.url!} controls preload="metadata" className="max-h-96 w-full rounded-lg bg-black" />)}
      {others.map((m) => (
        <a key={m.id} href={m.url ?? '#'} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm hover:bg-subtle">
          <FileText className="h-4 w-4 shrink-0 text-muted" /><span className="truncate">{m.fileName ?? m.url}</span>{m.sizeBytes ? <span className="text-xs text-muted">{bytes(m.sizeBytes)}</span> : null}
        </a>
      ))}
    </div>
  );
}

export function PostCard({ post, expandComments = false }: { post: Post; expandComments?: boolean }) {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const [showComments, setShowComments] = useState(expandComments);
  const [menu, setMenu] = useState(false);
  const [picker, setPicker] = useState(false);
  const [editing, setEditing] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [whoReacted, setWhoReacted] = useState(false);
  const [VisIcon, visLabel] = VIS[post.visibility];
  const mine = reactionOf(post.myReaction);

  async function react(type: ReactionType | null) {
    setPicker(false);
    const prev = { myReaction: post.myReaction, reactionCount: post.reactionCount };
    const next = type === null ? { myReaction: null, reactionCount: Math.max(0, prev.reactionCount - 1) } : { myReaction: type, reactionCount: prev.reactionCount + (prev.myReaction ? 0 : 1) };
    patchPost(qc, post.id, next); // optimistic
    try {
      const r = await (type ? api<typeof next>(`/posts/${post.id}/reaction`, { method: 'PUT', body: { type } }) : api<typeof next>(`/posts/${post.id}/reaction`, { method: 'DELETE' }));
      patchPost(qc, post.id, r);
    } catch (e) { patchPost(qc, post.id, prev); toast.error(errorMessage(e)); }
  }
  async function bookmark() {
    const next = !post.bookmarked;
    patchPost(qc, post.id, { bookmarked: next });
    try { await api('/bookmarks', { method: next ? 'POST' : 'DELETE', body: { targetType: 'POST', targetId: post.id } }); toast.success(next ? 'Đã lưu bài viết' : 'Đã bỏ lưu'); }
    catch (e) { patchPost(qc, post.id, { bookmarked: !next }); toast.error(errorMessage(e)); }
  }
  async function share() {
    try { const r = await api<{ shareCount: number }>(`/posts/${post.id}/share`, { body: {} }); patchPost(qc, post.id, { shareCount: r.shareCount });
      await navigator.clipboard?.writeText(`${location.origin}/posts/${post.id}`).catch(() => undefined); toast.success('Đã sao chép liên kết bài viết'); }
    catch (e) { toast.error(errorMessage(e)); }
  }
  async function remove() {
    if (!window.confirm('Xóa bài viết này?')) return;
    try { await api(`/posts/${post.id}`, { method: 'DELETE' }); removePost(qc, post.id); toast.success('Đã xóa bài viết'); } catch (e) { toast.error(errorMessage(e)); }
  }
  async function pin() {
    try { const p = await api<Post>(`/posts/${post.id}/pin`, { method: post.isPinned ? 'DELETE' : 'POST' }); patchPost(qc, post.id, { isPinned: p.isPinned }); void qc.invalidateQueries({ queryKey: ['feed'] }); }
    catch (e) { toast.error(errorMessage(e)); }
  }
  async function approve() {
    try { await api(`/posts/${post.id}/approve`, { method: 'POST' }); toast.success('Đã duyệt bài viết'); void qc.invalidateQueries({ queryKey: ['feed'] }); } catch (e) { toast.error(errorMessage(e)); }
  }

  return (
    <Card
      className="surface-hover overflow-visible rounded-2xl border border-line bg-card shadow-sm transition-shadow duration-200 hover:shadow-md"
      aria-label={`Bài viết của ${post.author.fullName}`}
    >
      <article>
        <header className="flex items-start gap-3 p-4 pb-3 sm:p-5 sm:pb-3">
          <Link href={`/profile/${post.author.id}`}><Avatar name={post.author.fullName} src={post.author.avatarUrl} /></Link>
          <div className="min-w-0 flex-1">
            <Link href={`/profile/${post.author.id}`} className="text-sm font-semibold tracking-tight text-fg hover:text-primary hover:underline">{post.author.fullName}</Link>
            {post.group && <> <span className="text-muted">›</span> <Link href={`/groups/${post.group.id}`} className="font-medium text-primary hover:underline">{post.group.name}</Link></>}
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
              {post.author.position && <span>{post.author.position} ·</span>}
              <Link href={`/posts/${post.id}`} className="hover:underline">{timeAgo(post.publishedAt ?? post.createdAt)}</Link>
              {post.editedAt && <span>· đã chỉnh sửa</span>}
              <span className="inline-flex items-center gap-0.5" title={visLabel}><VisIcon className="h-3 w-3" aria-hidden />{visLabel}</span>
            </p>
          </div>
          {post.isPinned && <Badge tone="primary"><Pin className="mr-1 h-3 w-3" />Đã ghim</Badge>}
          {post.status === 'DRAFT' && <Badge tone="warn">Bản nháp</Badge>}
          {post.status === 'PENDING_REVIEW' && <Badge tone="warn">Chờ duyệt</Badge>}
          <div className="relative">
            <button aria-label="Tùy chọn" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)} className="flex h-9 w-9 items-center justify-center rounded-xl text-muted transition-colors hover:bg-subtle hover:text-fg"><MoreHorizontal className="h-5 w-5" /></button>
            {menu && (
              <div role="menu" className="absolute right-0 z-20 mt-1 w-44 rounded-lg border border-line bg-card py-1 text-sm shadow-lg" onClick={() => setMenu(false)}>
                {post.can.edit && <button role="menuitem" className="block w-full px-3 py-1.5 text-left hover:bg-subtle" onClick={() => setEditing(true)}>Chỉnh sửa</button>}
                {post.can.moderate && post.status === 'PUBLISHED' && <button role="menuitem" className="block w-full px-3 py-1.5 text-left hover:bg-subtle" onClick={() => void pin()}>{post.isPinned ? 'Bỏ ghim' : 'Ghim bài viết'}</button>}
                {post.can.moderate && post.status === 'PENDING_REVIEW' && <button role="menuitem" className="block w-full px-3 py-1.5 text-left hover:bg-subtle" onClick={() => void approve()}>Duyệt bài</button>}
                {post.can.delete && <button role="menuitem" className="block w-full px-3 py-1.5 text-left text-danger hover:bg-subtle" onClick={() => void remove()}>Xóa</button>}
                {post.author.id !== me?.id && <button role="menuitem" className="block w-full px-3 py-1.5 text-left hover:bg-subtle" onClick={() => setReporting(true)}>Báo cáo</button>}
              </div>
            )}
          </div>
        </header>

        <div className="px-4 pb-4 sm:px-5">
          {post.title && <h3 className="mb-2 text-lg font-bold leading-snug tracking-tight text-fg">{post.title}</h3>}
          <SafeHtml html={post.content} />
          {post.hashtags.length > 0 && (
            <p className="mt-1 flex flex-wrap gap-2 text-sm">{post.hashtags.map((h) => <Link key={h.name} href={`/search?q=${encodeURIComponent('#' + h.name)}`} className="text-primary hover:underline">#{h.displayName}</Link>)}</p>
          )}
        </div>
        {post.media.length > 0 && <MediaGrid media={post.media} />}

        <div className="flex items-center justify-between px-4 py-1.5 text-sm text-muted">
          <button onClick={() => post.reactionCount > 0 && setWhoReacted(true)} className="hover:underline">{post.reactionCount > 0 ? `${post.reactionCount} lượt thích` : ''}</button>
          <span>{post.commentCount} bình luận · {post.shareCount} chia sẻ</span>
        </div>
        <div className="grid grid-cols-4 gap-1 border-t border-line bg-subtle/40 px-2 py-2 sm:px-3">
          <div className="relative" onMouseLeave={() => setPicker(false)}>
            <Button variant="ghost" className={`w-full ${mine ? 'text-primary' : ''}`} onClick={() => void react(post.myReaction ? null : 'LIKE')} onMouseEnter={() => setPicker(true)} aria-pressed={!!mine}>
              <span aria-hidden>{mine ? mine.emoji : '👍'}</span><span className="hidden sm:inline">{mine ? mine.label : 'Thích'}</span>
            </Button>
            {picker && (
              <div role="group" aria-label="Chọn cảm xúc" className="absolute bottom-full left-0 z-20 flex gap-1 rounded-full border border-line bg-card p-1 shadow-lg">
                {REACTIONS.map((r) => <button key={r.type} title={r.label} aria-label={r.label} onClick={() => void react(r.type)} className="rounded-full p-1 text-xl transition-transform hover:scale-125">{r.emoji}</button>)}
              </div>
            )}
          </div>
          <Button variant="ghost" onClick={() => setShowComments(!showComments)} aria-expanded={showComments}><MessageCircle className="h-4 w-4" /><span className="hidden sm:inline">Bình luận</span></Button>
          <Button variant="ghost" onClick={() => void share()}><Share2 className="h-4 w-4" /><span className="hidden sm:inline">Chia sẻ</span></Button>
          <Button variant="ghost" className={post.bookmarked ? 'text-primary' : ''} onClick={() => void bookmark()} aria-pressed={post.bookmarked}><Bookmark className={`h-4 w-4 ${post.bookmarked ? 'fill-current' : ''}`} /><span className="hidden sm:inline">Lưu</span></Button>
        </div>
        {showComments && <CommentSection post={post} />}
      </article>
      <Modal open={editing} onClose={() => setEditing(false)} title="Chỉnh sửa bài viết" wide><PostComposer post={post} onDone={() => setEditing(false)} /></Modal>
      <ReportDialog target={reporting ? { type: 'POST', id: post.id } : null} onClose={() => setReporting(false)} />
      <ReactionsModal postId={post.id} open={whoReacted} onClose={() => setWhoReacted(false)} />
    </Card>
  );
}

function ReactionsModal({ postId, open, onClose }: { postId: string; open: boolean; onClose: () => void }) {
  const { data } = useQuery({ queryKey: ['reactions', postId], enabled: open, queryFn: () => api<Paged<{ id: string; type: ReactionType; user: Post['author'] }> & { summary: Record<string, number> }>(`/posts/${postId}/reactions`, { query: { limit: 50 } }) });
  return (
    <Modal open={open} onClose={onClose} title="Người đã bày tỏ cảm xúc">
      {data && <p className="mb-3 flex flex-wrap gap-3 text-sm">{Object.entries(data.summary).map(([t, n]) => <span key={t}>{reactionOf(t)?.emoji} {n}</span>)}</p>}
      <ul className="space-y-2">
        {data?.items.map((r) => (
          <li key={r.id} className="flex items-center gap-2"><Avatar name={r.user.fullName} src={r.user.avatarUrl} size={32} /><Link href={`/profile/${r.user.id}`} className="flex-1 text-sm hover:underline">{r.user.fullName}</Link><span>{reactionOf(r.type)?.emoji}</span></li>
        ))}
      </ul>
    </Modal>
  );
}
