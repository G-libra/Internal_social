'use client';
import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';
import { useEffect, useRef, type ReactNode } from 'react';
import { api, errorMessage } from '@/lib/api';
import type { Paged } from '@/lib/types';
import { EmptyState, ErrorState, Skeleton, Spinner } from '@/components/ui';

/** Cursor-paginated list backed by the API's { items, pageInfo } envelope. */
export function usePaged<T>(key: unknown[], path: string, query: Record<string, string | number | boolean | undefined> = {}, enabled = true) {
  const q = useInfiniteQuery<Paged<T>, Error, InfiniteData<Paged<T>>, unknown[], string | undefined>({
    queryKey: key, enabled, initialPageParam: undefined,
    queryFn: ({ pageParam, signal }) => api<Paged<T>>(path, { query: { limit: 20, ...query, cursor: pageParam }, signal }),
    getNextPageParam: (last) => last.pageInfo.nextCursor ?? undefined,
  });
  return { ...q, items: q.data?.pages.flatMap((p) => p.items) ?? [] };
}

type PagedResult<T> = ReturnType<typeof usePaged<T>>;

/** Renders a paged result with skeleton / empty / error states and an IntersectionObserver "load more" sentinel. */
export function InfiniteList<T extends { id?: string }>({
  q, render, empty, skeleton = 3, reverse = false,
}: { q: PagedResult<T>; render: (item: T) => ReactNode; empty: { title: string; hint?: string }; skeleton?: number; reverse?: boolean }) {
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting && !isFetchingNextPage) void fetchNextPage(); }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (q.isPending) return <div className="space-y-3">{Array.from({ length: skeleton }, (_, i) => <Skeleton key={i} className="h-28 w-full" />)}</div>;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />;
  if (q.items.length === 0) return <EmptyState {...empty} />;
  const items = reverse ? [...q.items].reverse() : q.items;
  return (
    <>
      {reverse && <div ref={sentinel} />}
      {reverse && isFetchingNextPage && <Spinner />}
      {items.map((it, i) => <div key={it.id ?? i}>{render(it)}</div>)}
      {!reverse && <div ref={sentinel} />}
      {!reverse && isFetchingNextPage && <Spinner />}
    </>
  );
}
