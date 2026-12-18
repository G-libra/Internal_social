'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Card, Tabs } from '@/components/ui';
import { InfiniteList, usePaged } from '@/hooks/use-paged';
import { PostCard } from '@/features/posts/post-card';
import { dateOnly } from '@/lib/format';
import type { DocItem, NewsItem, Post } from '@/lib/types';

type T = 'POST' | 'DOCUMENT' | 'NEWS';
export default function Bookmarks() {
  const [type, setType] = useState<T>('POST');
  const q = usePaged<Post & DocItem & NewsItem>(['bookmarks', type], '/bookmarks', { type });
  return (
    <>
      <h1 className="text-xl font-semibold">Đã lưu</h1>
      <Tabs value={type} onChange={setType} items={[{ id: 'POST', label: 'Bài viết' }, { id: 'DOCUMENT', label: 'Tài liệu' }, { id: 'NEWS', label: 'Tin tức' }]} />
      <div className="space-y-4">
        <InfiniteList q={q} empty={{ title: 'Chưa lưu mục nào', hint: 'Nhấn "Lưu" trên bài viết, tài liệu hoặc tin tức để xem lại sau.' }} render={(it) =>
          type === 'POST' ? <div className="mb-4"><PostCard post={it as Post} /></div> : (
            <Card className="mb-3 p-3"><Link href={type === 'NEWS' ? `/news/${it.id}` : '/documents'} className="font-medium hover:underline">{(it as NewsItem).title}</Link><p className="text-xs text-muted">{dateOnly((it as DocItem).createdAt ?? (it as NewsItem).publishedAt ?? '')}</p></Card>
          )} />
      </div>
    </>
  );
}
