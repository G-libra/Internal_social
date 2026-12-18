'use client';
import { useQuery } from '@tanstack/react-query';
import { Plus, Shield } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { api } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { isStaff } from '@/lib/perm';
import type { Brief, EventItem, NewsItem, Paged, UserProfile } from '@/lib/types';
import { Avatar, Card, Skeleton } from '@/components/ui';
import { useAuth } from '@/stores/auth';
import { useUi } from '@/stores/ui';
import { ADMIN_NAV, NAV } from './nav';


export function LeftNav({ admin }: { admin?: boolean }) {
  const path = usePathname();
  const user = useAuth((s) => s.user);
  const unread = useQuery({
    queryKey: ['unread'],
    queryFn: () => api<{ unreadCount: number }>('/notifications/unread-count'),
  });

  const items = admin
    ? ADMIN_NAV.map((i) => ({ ...i, icon: Shield }))
    : NAV;

  const active = (href: string) =>
    href === '/'
      ? path === '/'
      : href === '/admin'
        ? path === '/admin'
        : path.startsWith(href);

  return (
    <nav
      aria-label={admin ? 'Menu quản trị' : 'Menu chính'}
      className="space-y-1 rounded-2xl border border-line bg-card p-2 shadow-sm"
    >
      {items.map(({ href, label, icon: Icon }) => (
        <Link
          key={label}
          href={href}
          aria-current={active(href) ? 'page' : undefined}
          className={cn(
            'group flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-all',
            'hover:bg-subtle hover:text-fg',
            active(href) && 'bg-primary/10 text-primary shadow-sm'
          )}
        >
          <Icon className="h-5 w-5" aria-hidden />
          {label}

          {href === '/notifications' &&
            (unread.data?.unreadCount ?? 0) > 0 && (
              <span className="ml-auto rounded-full bg-danger px-1.5 text-xs text-white">
                {unread.data?.unreadCount}
              </span>
            )}
        </Link>
      ))}

      {!admin && isStaff(user) && (
        <Link
          href="/admin"
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium hover:bg-subtle"
        >
          <Shield className="h-5 w-5" aria-hidden />
          Quản trị
        </Link>
      )}
    </nav>
  );
}


function Widget({ title, children, href }: { title: string; children: React.ReactNode; href?: string }) {
  return (
    <Card className="surface-hover rounded-2xl p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">{title}</h2>{href && <Link href={href} className="text-xs text-primary hover:underline">Xem tất cả</Link>}</div>
      {children}
    </Card>
  );
}
const Loading = () => <div className="space-y-2"><Skeleton className="h-8" /><Skeleton className="h-8" /></div>;
const None = ({ text }: { text: string }) => <p className="text-sm text-muted">{text}</p>;

/** Right rail. Birthdays are intentionally absent: the data model has no date of birth (privacy by design). */
export function RightSidebar() {
  const events = useQuery({ queryKey: ['widget', 'events'], queryFn: () => api<Paged<EventItem>>('/events', { query: { scope: 'upcoming', limit: 3 } }) });
  const hires = useQuery({ queryKey: ['widget', 'hires'], queryFn: () => api<UserProfile[]>('/users/new') });
  const online = useQuery({ queryKey: ['widget', 'online'], queryFn: () => api<Brief[]>('/presence/online'), refetchInterval: 60_000 });
  const trending = useQuery({ queryKey: ['widget', 'trending'], queryFn: () => api<{ name: string; displayName: string; posts: number }[]>('/hashtags/trending', { query: { days: 7, limit: 6 } }) });
  const notices = useQuery({ queryKey: ['news', 'widget'], queryFn: () => api<Paged<NewsItem>>('/news', { query: { type: 'ANNOUNCEMENT', limit: 3 } }) });
  return (
    <aside className="space-y-4" aria-label="Thông tin nhanh">
      <Widget title="Thông báo nội bộ" href="/news">
        {notices.isPending ? <Loading /> : notices.data?.items.length ? <ul className="space-y-2">{notices.data.items.map((n) => <li key={n.id}><Link href={`/news/${n.id}`} className="text-sm hover:underline">{n.title}</Link></li>)}</ul> : <None text="Không có thông báo mới." />}
      </Widget>
      <Widget title="Sự kiện sắp tới" href="/events">
        {events.isPending ? <Loading /> : events.data?.items.length ? <ul className="space-y-2">{events.data.items.map((e) => <li key={e.id} className="text-sm"><Link href="/events" className="font-medium hover:underline">{e.title}</Link><span className="block text-xs text-muted">{dateTime(e.startAt)}</span></li>)}</ul> : <None text="Chưa có sự kiện." />}
      </Widget>
      <Widget title="Nhân viên mới" href="/people">
        {hires.isPending ? <Loading /> : hires.data?.length ? <ul className="space-y-2">{hires.data.slice(0, 4).map((u) => <li key={u.id}><Link href={`/profile/${u.id}`} className="flex items-center gap-2 text-sm hover:underline"><Avatar name={u.fullName} src={u.avatarUrl} size={28} />{u.fullName}</Link></li>)}</ul> : <None text="Chưa có nhân viên mới." />}
      </Widget>
      <Widget title="Chủ đề nổi bật">
        {trending.isPending ? <Loading /> : trending.data?.length ? <ul className="flex flex-wrap gap-2">{trending.data.map((t) => <li key={t.name}><Link href={`/search?q=${encodeURIComponent('#' + t.name)}`} className="rounded-full bg-subtle px-2.5 py-1 text-sm text-primary hover:opacity-80">#{t.displayName}</Link></li>)}</ul> : <None text="Chưa có chủ đề nổi bật." />}
      </Widget>
      <Widget title={`Đang online${online.data ? ` (${online.data.length})` : ''}`}>
        {online.isPending ? <Loading /> : online.data?.length ? <ul className="space-y-2">{online.data.slice(0, 8).map((u) => <li key={u.id}><Link href={`/profile/${u.id}`} className="flex items-center gap-2 text-sm hover:underline"><Avatar name={u.fullName} src={u.avatarUrl} size={28} online />{u.fullName}</Link></li>)}</ul> : <None text="Chưa có ai online." />}
      </Widget>
    </aside>
  );
}

export function BottomNav() {
  const path = usePathname();
  const user = useAuth((s) => s.user);
  const open = useUi((s) => s.openComposer);
  const items = [{ href: '/', label: 'Trang chủ', icon: NAV[0].icon }, { href: '/groups', label: 'Nhóm', icon: NAV[2].icon }, { href: '/messages', label: 'Tin nhắn', icon: NAV[9].icon }, { href: '/notifications', label: 'Thông báo', icon: NAV[10].icon }, { href: `/profile/${user?.id}`, label: 'Cá nhân', icon: NAV[4].icon }];
  return (
    <>
      <button onClick={() => open(true)} aria-label="Tạo bài viết" className="fixed bottom-20 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-fg shadow-xl transition-transform hover:scale-105 active:scale-95 md:hidden"><Plus className="h-6 w-6" /></button>
      <nav aria-label="Điều hướng nhanh" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(15,23,42,0.05)] backdrop-blur-xl md:hidden">
        {items.map(({ href, label, icon: Icon }) => (
          <Link key={label} href={href} aria-current={(href === '/' ? path === '/' : path.startsWith(href)) ? 'page' : undefined}
            className={cn('flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px]', (href === '/' ? path === '/' : path.startsWith(href)) ? 'text-primary' : 'text-muted')}>
            <Icon className="h-5 w-5" aria-hidden />{label}
          </Link>
        ))}
      </nav>
    </>
  );
}
