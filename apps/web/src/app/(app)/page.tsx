'use client';
import { useQuery } from '@tanstack/react-query';
import { Flame } from 'lucide-react';
import { api } from '@/lib/api';
import type { Post } from '@/lib/types';
import { Card } from '@/components/ui';
import { ComposerPrompt, Feed } from '@/features/posts/feed';

export default function Home() {
  const featured = useQuery({ queryKey: ['feed', 'featured'], queryFn: () => api<Post[]>('/posts/featured') });
  return (
    <>
      <ComposerPrompt />
      {featured.data && featured.data.length > 0 && (
        <Card className="p-3">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Flame className="h-4 w-4 text-warn" aria-hidden />Bài viết nổi bật</h2>
          <ul className="space-y-1">{featured.data.slice(0, 3).map((p) => <li key={p.id}><a href={`/posts/${p.id}`} className="text-sm hover:underline">{p.title ?? p.author.fullName} <span className="text-muted">· {p.reactionCount} thích · {p.commentCount} bình luận</span></a></li>)}</ul>
        </Card>
      )}
      <Feed />
    </>
  );
}
