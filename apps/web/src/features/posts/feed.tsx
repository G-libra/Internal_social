'use client';
import { useQuery } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { api } from '@/lib/api';
import type { Post } from '@/lib/types';
import { Avatar, Card } from '@/components/ui';
import { InfiniteList, usePaged } from '@/hooks/use-paged';
import { useAuth } from '@/stores/auth';
import { useUi } from '@/stores/ui';
import { PostCard } from './post-card';

/** "What's on your mind" prompt that opens the composer modal. */
export function ComposerPrompt({ groupId, onOpen }: { groupId?: string; onOpen?: () => void }) {
  const me = useAuth((s) => s.user);
  const open = useUi((s) => s.openComposer);
  return (
    <Card className="flex items-center gap-3 p-3">
      <Avatar name={me?.fullName ?? ''} src={me?.avatarUrl} />
      <button onClick={() => (onOpen ? onOpen() : open(true))} data-group={groupId} className="flex-1 rounded-full bg-subtle px-4 py-2 text-left text-sm text-muted hover:opacity-80" aria-label="Tạo bài viết">
        Bạn đang nghĩ gì, {me?.fullName.split(' ').slice(-1)[0]}?
      </button>
      <Pencil className="h-5 w-5 text-muted" aria-hidden />
    </Card>
  );
}

export function Feed({ params = {}, showPinned = true }: { params?: Record<string, string | boolean | undefined>; showPinned?: boolean }) {
  const q = usePaged<Post>(['feed', params], '/posts', { ...params, excludePinned: showPinned ? true : undefined });
  const pinned = useQuery({ queryKey: ['feed', 'pinned', params.groupId ?? ''], enabled: showPinned, queryFn: () => api<Post[]>('/posts/pinned', { query: { groupId: params.groupId as string | undefined } }) });
  return (
    <div className="space-y-4">
      {showPinned && pinned.data?.map((p) => <PostCard key={`pin-${p.id}`} post={p} />)}
      <InfiniteList q={q} render={(p) => <div className="mb-4"><PostCard post={p} /></div>} empty={{ title: 'Chưa có bài viết nào', hint: 'Hãy là người đầu tiên chia sẻ điều gì đó với đồng nghiệp.' }} />
    </div>
  );
}
