'use client';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { api, errorMessage } from '@/lib/api';
import type { Post } from '@/lib/types';
import { ErrorState, Skeleton } from '@/components/ui';
import { PostCard } from '@/features/posts/post-card';

export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ['post', id], queryFn: () => api<Post>(`/posts/${id}`) });
  if (q.isPending) return <Skeleton className="h-64 w-full" />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />;
  return <PostCard post={q.data} expandComments />;
}
