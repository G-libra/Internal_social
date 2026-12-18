'use client';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Brief, Paged, UserProfile } from '@/lib/types';
import { useAuth } from '@/stores/auth';
import { Avatar, Input } from '@/components/ui';

export const useDebounced = <T,>(v: T, ms = 250): T => {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
};

/** Search-as-you-type picker for one or many colleagues. */
export function UserPicker({ value, onChange, single, placeholder = 'Tìm theo tên hoặc mã nhân viên…' }: { value: Brief[]; onChange: (v: Brief[]) => void; single?: boolean; placeholder?: string }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim());
  const me = useAuth((s) => s.user?.id);
  const { data } = useQuery({ queryKey: ['user-pick', dq], enabled: dq.length >= 1, queryFn: () => api<Paged<UserProfile>>('/users', { query: { q: dq, limit: 8 } }) });
  const picked = new Set(value.map((v) => v.id));
  const results = (data?.items ?? []).filter((u) => u.id !== me && !picked.has(u.id));
  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((u) => (
            <span key={u.id} className="inline-flex items-center gap-1 rounded-full bg-subtle py-0.5 pl-1 pr-2 text-sm">
              <Avatar name={u.fullName} src={u.avatarUrl} size={20} />{u.fullName}
              <button type="button" aria-label={`Bỏ ${u.fullName}`} onClick={() => onChange(value.filter((x) => x.id !== u.id))}><X className="h-3.5 w-3.5" /></button>
            </span>
          ))}
        </div>
      )}
      {(!single || value.length === 0) && <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label="Tìm người dùng" />}
      {results.length > 0 && (
        <ul className="max-h-48 overflow-y-auto rounded-lg border border-line">
          {results.map((u) => (
            <li key={u.id}>
              <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-subtle"
                onClick={() => { onChange(single ? [u] : [...value, u]); setQ(''); }}>
                <Avatar name={u.fullName} src={u.avatarUrl} size={28} />
                <span className="text-sm">{u.fullName}<span className="block text-xs text-muted">{u.position} · {u.department?.name}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
