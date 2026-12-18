'use client';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import type { Notification } from '@/lib/types';
import { Avatar, Button, Card } from '@/components/ui';
import { InfiniteList, usePaged } from '@/hooks/use-paged';
import { cn } from '@/lib/cn';

const TEXT: Record<string, (d: Record<string, unknown>) => string> = {
  POST_REACTION: () => 'đã bày tỏ cảm xúc về bài viết của bạn',
  POST_COMMENT: () => 'đã bình luận bài viết của bạn',
  COMMENT_REPLY: () => 'đã trả lời bình luận của bạn',
  MENTION: () => 'đã nhắc đến bạn',
  NEW_FOLLOWER: () => 'đã bắt đầu theo dõi bạn',
  NEW_MESSAGE: (d) => `đã nhắn tin: ${String(d.preview ?? '')}`,
  GROUP_INVITE: (d) => (d.kind === 'join_approved' ? 'đã duyệt yêu cầu tham gia nhóm của bạn' : 'đã mời bạn vào một nhóm'),
  GROUP_JOIN_REQUEST: () => 'muốn tham gia nhóm của bạn',
  POST_APPROVED: () => 'đã duyệt bài viết của bạn',
  ANNOUNCEMENT: (d) => `Thông báo mới: ${String(d.title ?? '')}`,
  MODERATION_WARNING: (d) => `Cảnh báo từ quản trị viên${d.note ? `: ${String(d.note)}` : ''}`,
};

function href(n: Notification): string {
  const d = n.data as Record<string, string | undefined>;
  switch (n.type) {
    case 'POST_REACTION': case 'POST_COMMENT': case 'COMMENT_REPLY': case 'MENTION': case 'POST_APPROVED': return d.postId ? `/posts/${d.postId}` : '/';
    case 'NEW_FOLLOWER': return n.actor ? `/profile/${n.actor.id}` : '/';
    case 'NEW_MESSAGE': return `/messages?c=${d.conversationId ?? ''}`;
    case 'GROUP_INVITE': case 'GROUP_JOIN_REQUEST': return d.groupId ? `/groups/${d.groupId}` : '/groups';
    case 'ANNOUNCEMENT': return d.newsId ? `/news/${d.newsId}` : '/news';
    default: return '/';
  }
}

export default function NotificationsPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const q = usePaged<Notification>(['notifications'], '/notifications');
  async function open(n: Notification) {
    if (!n.readAt) { const r = await api<{ unreadCount: number }>(`/notifications/${n.id}/read`, { method: 'PATCH' }); qc.setQueryData(['unread'], r); void qc.invalidateQueries({ queryKey: ['notifications'] }); }
    router.push(href(n));
  }
  async function readAll() { await api('/notifications/read-all', { method: 'PATCH' }); qc.setQueryData(['unread'], { unreadCount: 0 }); void qc.invalidateQueries({ queryKey: ['notifications'] }); }
  return (
    <>
      <div className="flex items-center justify-between"><h1 className="text-xl font-semibold">Thông báo</h1><Button variant="secondary" size="sm" onClick={() => void readAll()}>Đánh dấu tất cả đã đọc</Button></div>
      <Card className="divide-y divide-line">
        <InfiniteList q={q} empty={{ title: 'Chưa có thông báo' }} render={(n) => (
          <button onClick={() => void open(n)} className={cn('flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-subtle', !n.readAt && 'bg-primary/5')}>
            <Avatar name={n.actor?.fullName ?? 'HT'} src={n.actor?.avatarUrl} />
            <span className="flex-1 text-sm"><b>{n.actor?.fullName ?? 'Hệ thống'}</b> {(TEXT[n.type] ?? (() => 'có hoạt động mới'))(n.data)}<span className="block text-xs text-muted">{timeAgo(n.createdAt)}</span></span>
            {!n.readAt && <span className="mt-2 h-2 w-2 rounded-full bg-primary" aria-label="Chưa đọc" />}
          </button>
        )} />
      </Card>
    </>
  );
}
