'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { bytes } from '@/lib/format';
import type { DocItem, Group, Post, UserProfile } from '@/lib/types';
import { Avatar, Card, EmptyState, ErrorState, Select, Skeleton, Tabs } from '@/components/ui';
import { PostCard } from '@/features/posts/post-card';

interface Result { query: string; users: UserProfile[]; posts: Post[]; groups: Group[]; departments: { id: string; code: string; name: string }[]; documents: DocItem[]; hashtags: { name: string; displayName: string; postCount: number }[] }
const TABS = [['all', 'Tất cả'], ['users', 'Nhân viên'], ['posts', 'Bài viết'], ['groups', 'Nhóm'], ['departments', 'Phòng ban'], ['documents', 'Tài liệu'], ['hashtags', 'Hashtag']] as const;
type Tab = (typeof TABS)[number][0];

function Section({ title, children, show }: { title: string; children: React.ReactNode; show: boolean }) {
  return show ? <section className="space-y-2"><h2 className="text-sm font-semibold text-muted">{title}</h2>{children}</section> : null;
}

function Inner() {
  const params = useSearchParams();
  const router = useRouter();
  const q = params.get('q') ?? '';
  const [tab, setTab] = useState<Tab>('all');
  const [sort, setSort] = useState<'relevance' | 'recent'>('relevance');
  const res = useQuery({ queryKey: ['search', q, tab, sort], enabled: q.length > 0, queryFn: () => api<Result>('/search', { query: { q, type: tab, sort } }) });
  const r = res.data;
  const none = r && !r.users.length && !r.posts.length && !r.groups.length && !r.departments.length && !r.documents.length && !r.hashtags.length;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-semibold">Kết quả cho “{q}”</h1>
        {(tab === 'posts' || tab === 'documents') && <Select aria-label="Sắp xếp" className="w-auto" value={sort} onChange={(e) => setSort(e.target.value as 'relevance' | 'recent')}><option value="relevance">Liên quan nhất</option><option value="recent">Mới nhất</option></Select>}</div>
      <Tabs value={tab} onChange={setTab} items={TABS.map(([id, label]) => ({ id, label }))} />
      {!q && <EmptyState title="Nhập từ khóa để tìm kiếm" />}
      {res.isPending && q && <Skeleton className="h-40 w-full" />}
      {res.isError && <ErrorState message={errorMessage(res.error)} onRetry={() => void res.refetch()} />}
      {none && <EmptyState title="Không tìm thấy kết quả" hint="Thử từ khóa khác, có hoặc không dấu đều được." />}
      {r && (
        <div className="space-y-6">
          <Section title="Nhân viên" show={r.users.length > 0}>{r.users.map((u) => <Card key={u.id} className="p-3"><Link href={`/profile/${u.id}`} className="flex items-center gap-3"><Avatar name={u.fullName} src={u.avatarUrl} /><span><b className="block text-sm">{u.fullName}</b><span className="text-xs text-muted">{u.position} · {u.department?.name}</span></span></Link></Card>)}</Section>
          <Section title="Hashtag" show={r.hashtags.length > 0}><div className="flex flex-wrap gap-2">{r.hashtags.map((h) => <button key={h.name} onClick={() => router.push(`/search?q=${encodeURIComponent('#' + h.name)}`)} className="rounded-full bg-subtle px-3 py-1 text-sm text-primary">#{h.displayName} <span className="text-muted">({h.postCount})</span></button>)}</div></Section>
          <Section title="Nhóm" show={r.groups.length > 0}>{r.groups.map((g) => <Card key={g.id} className="p-3"><Link href={`/groups/${g.id}`} className="font-medium hover:underline">{g.name}</Link><p className="text-xs text-muted">{g.memberCount} thành viên</p></Card>)}</Section>
          <Section title="Phòng ban" show={r.departments.length > 0}>{r.departments.map((d) => <Card key={d.id} className="p-3"><Link href={`/departments?selected=${d.id}`} className="font-medium hover:underline">{d.name}</Link></Card>)}</Section>
          <Section title="Tài liệu" show={r.documents.length > 0}>{r.documents.map((d) => <Card key={d.id} className="p-3"><Link href="/documents" className="font-medium hover:underline">{d.title}</Link><p className="text-xs text-muted">{d.file?.fileName} {d.file && `· ${bytes(d.file.sizeBytes)}`}</p></Card>)}</Section>
          <Section title="Bài viết" show={r.posts.length > 0}><div className="space-y-4">{r.posts.map((p) => <PostCard key={p.id} post={p} />)}</div></Section>
        </div>
      )}
    </>
  );
}
export default function SearchPage() { return <Suspense><Inner /></Suspense>; }
