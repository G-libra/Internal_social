'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { useParams } from 'next/navigation';
import { api, errorMessage } from '@/lib/api';
import { dateTime } from '@/lib/format';
import type { NewsItem } from '@/lib/types';
import { Button, Card, ErrorState, Skeleton } from '@/components/ui';
import { SafeHtml } from '@/components/ui/safe-html';
import { toast } from '@/stores/ui';
import { useState } from 'react';

export default function NewsDetail() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [saved, setSaved] = useState(false);
  const q = useQuery({ queryKey: ['news', 'detail', id], queryFn: () => api<NewsItem>(`/news/${id}`) });
  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />;
  const n = q.data;
  async function toggle() {
    try { await api('/bookmarks', { method: saved ? 'DELETE' : 'POST', body: { targetType: 'NEWS', targetId: id } }); setSaved(!saved); toast.success(saved ? 'Đã bỏ lưu' : 'Đã lưu tin'); void qc.invalidateQueries({ queryKey: ['bookmarks'] }); } catch (e) { toast.error(errorMessage(e)); }
  }
  return (
    <Card className="space-y-3 p-5">
      {n.coverUrl && /* eslint-disable-next-line @next/next/no-img-element */ <img src={n.coverUrl} alt="" className="max-h-72 w-full rounded-lg object-cover" />}
      <h1 className="text-2xl font-semibold">{n.title}</h1>
      <p className="text-sm text-muted">{n.author.fullName} · {n.publishedAt && dateTime(n.publishedAt)} · {n.viewCount} lượt xem</p>
      <SafeHtml html={n.content ?? ''} />
      <Button variant="secondary" onClick={() => void toggle()}><Bookmark className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />{saved ? 'Đã lưu' : 'Lưu tin'}</Button>
    </Card>
  );
}
