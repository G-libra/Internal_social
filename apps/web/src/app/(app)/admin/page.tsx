'use client';
import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { bytes } from '@/lib/format';
import { Card, ErrorState, Select, Skeleton } from '@/components/ui';

type Series = { bucket: string; value: number }[];
interface Stats {
  range: string;
  kpi: { totalUsers: number; activeUsers: number; newUsers: number; totalPosts: number; postsToday: number; comments: number; openReports: number; groups: number; storageBytes: number };
  charts: { userGrowth: Series; postGrowth: Series; activeUsers: Series; engagement: Series; moderation: { created: Series; byStatus: { status: string; n: number }[] } };
}
// recharts is heavy: load it only on this page (code splitting)
const Charts = dynamic(() => import('./charts'), { ssr: false, loading: () => <Skeleton className="h-64 w-full" /> });
const RANGES = [['day', 'Ngày'], ['week', 'Tuần'], ['month', 'Tháng'], ['quarter', 'Quý'], ['year', 'Năm']] as const;

export default function Dashboard() {
  const [range, setRange] = useState<(typeof RANGES)[number][0]>('month');
  const q = useQuery({ queryKey: ['admin-stats', range], queryFn: () => api<Stats>('/admin/stats', { query: { range } }), staleTime: 60_000 });
  const k = q.data?.kpi;
  const cards: [string, string | number | undefined][] = [
    ['Tổng người dùng', k?.totalUsers], ['Đang hoạt động', k?.activeUsers], ['Người dùng mới', k?.newUsers], ['Tổng bài viết', k?.totalPosts],
    ['Bài viết hôm nay', k?.postsToday], ['Bình luận', k?.comments], ['Báo cáo chờ xử lý', k?.openReports], ['Nhóm', k?.groups], ['Dung lượng lưu trữ', k ? bytes(k.storageBytes) : undefined],
  ];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-semibold">Tổng quan hệ thống</h1><Select aria-label="Khoảng thời gian" className="w-auto" value={range} onChange={(e) => setRange(e.target.value as typeof range)}>{RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></div>
      {q.isError && <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {cards.map(([label, v]) => <Card key={label} className="p-4"><p className="text-sm text-muted">{label}</p>{v === undefined ? <Skeleton className="mt-1 h-8 w-20" /> : <p className="text-2xl font-semibold">{typeof v === 'number' ? v.toLocaleString('vi-VN') : v}</p>}</Card>)}
      </div>
      {q.data && <Charts data={q.data.charts} range={range} />}
    </>
  );
}
