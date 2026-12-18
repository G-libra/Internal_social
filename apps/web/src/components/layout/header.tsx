'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Home, LogOut, MessageCircle, Moon, Search, Settings, Shield, Sun, User } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, setToken } from '@/lib/api';
import { isStaff } from '@/lib/perm';
import { disconnectSocket } from '@/lib/socket';
import type { Conversation } from '@/lib/types';
import { Avatar } from '@/components/ui';
import { useDebounced } from '@/components/user-picker';
import { useAuth } from '@/stores/auth';

interface Suggest {
  users: { id: string; label: string; sub: string | null; avatarUrl: string | null }[];
  hashtags: { name: string; displayName: string }[];
  groups: { id: string; name: string }[];
  departments: { id: string; name: string }[];
}

function SearchBox() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const dq = useDebounced(q.trim(), 250);
  const box = useRef<HTMLDivElement>(null);
  const { data } = useQuery({ queryKey: ['suggest', dq], enabled: dq.length >= 1 && open, queryFn: () => api<Suggest>('/search/suggest', { query: { q: dq } }), staleTime: 60_000 });
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const go = (path: string) => { setOpen(false); setQ(''); router.push(path); };
  const empty = data && !data.users.length && !data.hashtags.length && !data.groups.length && !data.departments.length;
  return (
    <div ref={box} className="relative w-full max-w-xl">
      <form role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) go(`/search?q=${encodeURIComponent(q.trim())}`); }}>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Tìm người, bài viết, nhóm, tài liệu…"
          aria-label="Tìm kiếm"
          autoComplete="off"
          className="w-full rounded-xl border border-line bg-subtle py-2.5 pl-10 pr-4 text-sm transition-all placeholder:text-muted hover:border-primary/40 focus:border-primary focus:bg-card focus:ring-2 focus:ring-primary/10"
        />

      </form>
      {open && dq && data && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-96 overflow-y-auto rounded-lg border border-line bg-card py-1 text-sm shadow-lg">
          {empty && <p className="px-3 py-2 text-muted">Không có gợi ý. Nhấn Enter để tìm kiếm đầy đủ.</p>}
          {data.users.map((u) => <button key={u.id} onClick={() => go(`/profile/${u.id}`)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-subtle"><Avatar name={u.label} src={u.avatarUrl} size={24} />{u.label}<span className="text-xs text-muted">{u.sub}</span></button>)}
          {data.groups.map((g) => <button key={g.id} onClick={() => go(`/groups/${g.id}`)} className="block w-full px-3 py-1.5 text-left hover:bg-subtle">👥 {g.name}</button>)}
          {data.departments.map((d) => <button key={d.id} onClick={() => go(`/departments?selected=${d.id}`)} className="block w-full px-3 py-1.5 text-left hover:bg-subtle">🏢 {d.name}</button>)}
          {data.hashtags.map((h) => <button key={h.name} onClick={() => go(`/search?q=${encodeURIComponent('#' + h.name)}`)} className="block w-full px-3 py-1.5 text-left hover:bg-subtle">#{h.displayName}</button>)}
        </div>
      )}
    </div>
  );
}

function Badge({ n }: { n: number }) {
  return n > 0 ? <span className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-danger px-1 text-center text-[11px] font-semibold leading-[18px] text-white">{n > 99 ? '99+' : n}</span> : null;
}

export function Header() {
  const router = useRouter();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const [menu, setMenu] = useState(false);
  const [dark, setDark] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const unread = useQuery({ queryKey: ['unread'], queryFn: () => api<{ unreadCount: number }>('/notifications/unread-count'), refetchInterval: 90_000 });
  const convs = useQuery({ queryKey: ['conversations'], queryFn: () => api<Conversation[]>('/conversations'), staleTime: 30_000 });
  const msgUnread = (convs.data ?? []).reduce((a, c) => a + c.unreadCount, 0);
  useEffect(() => { setDark(document.documentElement.classList.contains('dark')); }, []);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const toggleTheme = () => { const d = !dark; setDark(d); document.documentElement.classList.toggle('dark', d); try { localStorage.setItem('theme', d ? 'dark' : 'light'); } catch { /* storage unavailable */ } };
  async function logout() {
    try { await fetch('/api/v1/auth/logout', { method: 'POST', headers: { 'X-Requested-With': 'XMLHttpRequest' }, credentials: 'same-origin' }); } catch { /* offline: still clear locally */ }
    setToken(null); disconnectSocket(); qc.clear(); useAuth.getState().clear(); router.replace('/login');
  }
  const iconBtn = 'relative flex h-10 w-10 items-center justify-center rounded-xl text-muted transition-colors hover:bg-subtle hover:text-fg';
  return (
    <header className="sticky top-0 z-40 flex h-16 items-center gap-3 border-b border-line bg-card/90 px-3 shadow-sm backdrop-blur-xl sm:gap-5 sm:px-5 lg:px-6">
      <Link
        href="/"
        className="flex shrink-0 items-center gap-2.5"
        aria-label="Enterprise Connect - Trang chủ"
      >
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-fg shadow-sm">
          <span className="text-lg font-bold">E</span>
        </span>

        <span className="hidden lg:block">
          <span className="block text-sm font-bold tracking-tight">
            Enterprise Connect
          </span>
          <span className="block text-[10px] font-medium text-muted">
            WORKPLACE COMMUNITY
          </span>
        </span>
      </Link>
      <SearchBox />
      <nav className="ml-auto flex items-center gap-1" aria-label="Tiện ích">
        <Link href="/" className={`${iconBtn} hidden md:block`} aria-label="Trang chủ"><Home className="h-5 w-5" /></Link>
        <Link href="/notifications" className={iconBtn} aria-label={`Thông báo${unread.data?.unreadCount ? `, ${unread.data.unreadCount} chưa đọc` : ''}`}><Bell className="h-5 w-5" /><Badge n={unread.data?.unreadCount ?? 0} /></Link>
        <Link href="/messages" className={iconBtn} aria-label="Tin nhắn"><MessageCircle className="h-5 w-5" /><Badge n={msgUnread} /></Link>
        <button onClick={toggleTheme} className={iconBtn} aria-label={dark ? 'Chế độ sáng' : 'Chế độ tối'}>{dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}</button>
        <div ref={menuRef} className="relative">
          <button
            onClick={() => setMenu(!menu)}
            aria-haspopup="menu"
            aria-expanded={menu}
            aria-label="Menu người dùng"
            className="rounded-full ring-2 ring-transparent transition-all hover:ring-primary/20"
          >
            <Avatar
              name={user?.fullName ?? ''}
              src={user?.avatarUrl}
              size={36}
            />
          </button>
          {menu && (
            <div role="menu" className="absolute right-0 mt-2 w-56 rounded-lg border border-line bg-card py-1 text-sm shadow-lg" onClick={() => setMenu(false)}>
              <p className="border-b border-line px-3 py-2"><span className="block font-medium">{user?.fullName}</span><span className="text-xs text-muted">{user?.email}</span></p>
              <Link role="menuitem" href={`/profile/${user?.id}`} className="flex items-center gap-2 px-3 py-2 hover:bg-subtle"><User className="h-4 w-4" />Hồ sơ cá nhân</Link>
              <Link role="menuitem" href="/settings" className="flex items-center gap-2 px-3 py-2 hover:bg-subtle"><Settings className="h-4 w-4" />Cài đặt</Link>
              {isStaff(user) && <Link role="menuitem" href="/admin" className="flex items-center gap-2 px-3 py-2 hover:bg-subtle"><Shield className="h-4 w-4" />Quản trị</Link>}
              <button role="menuitem" onClick={() => void logout()} className="flex w-full items-center gap-2 px-3 py-2 text-left text-danger hover:bg-subtle"><LogOut className="h-4 w-4" />Đăng xuất</button>
            </div>
          )}
        </div>
      </nav>
    </header>
  );
}
