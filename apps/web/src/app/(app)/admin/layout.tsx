'use client';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/ui';
import { isStaff } from '@/lib/perm';
import { useAuth } from '@/stores/auth';

/** UI guard only; every admin endpoint is enforced by the API (403) regardless. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const user = useAuth((s) => s.user);
  if (!isStaff(user)) return <EmptyState title="403 – Bạn không có quyền truy cập khu vực quản trị" />;
  return <>{children}</>;
}
