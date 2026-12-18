import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { Paged, Post } from '@/lib/types';

/** Apply a patch to a post wherever it is cached (feeds, detail, bookmarks) so counters update instantly everywhere. */
export function patchPost(qc: QueryClient, id: string, patch: Partial<Post> | ((p: Post) => Partial<Post>)) {
  const apply = (p: Post): Post => (p.id === id ? { ...p, ...(typeof patch === 'function' ? patch(p) : patch) } : p);
  // ['feed', 'pinned', ...] holds a plain array while other feed keys hold infinite pages: handle both shapes
  const infinite = (old: InfiniteData<Paged<Post>> | undefined) =>
    old && Array.isArray(old.pages) ? { ...old, pages: old.pages.map((pg) => ({ ...pg, items: pg.items.map(apply) })) } : old;
  qc.setQueriesData<InfiniteData<Paged<Post>>>({ queryKey: ['feed'] }, infinite);
  qc.setQueriesData<Post[]>({ queryKey: ['feed', 'pinned'] }, (old) => (Array.isArray(old) ? old.map(apply) : old));
  qc.setQueriesData<InfiniteData<Paged<Post>>>({ queryKey: ['bookmarks'] }, infinite);
  qc.setQueriesData<Post>({ queryKey: ['post', id] }, (old) => (old ? apply(old) : old));
}

export function removePost(qc: QueryClient, id: string) {
  qc.setQueriesData<InfiniteData<Paged<Post>>>({ queryKey: ['feed'] }, (old) =>
    old && Array.isArray(old.pages) ? { ...old, pages: old.pages.map((pg) => ({ ...pg, items: pg.items.filter((p) => p.id !== id) })) } : old);
}

export const REACTIONS = [
  { type: 'LIKE', emoji: '👍', label: 'Thích' }, { type: 'LOVE', emoji: '❤️', label: 'Yêu thích' }, { type: 'HAHA', emoji: '😆', label: 'Haha' },
  { type: 'WOW', emoji: '😮', label: 'Wow' }, { type: 'SAD', emoji: '😢', label: 'Buồn' }, { type: 'ANGRY', emoji: '😡', label: 'Phẫn nộ' },
] as const;
export const reactionOf = (t: string | null) => REACTIONS.find((r) => r.type === t);
