'use client';
import { Bar, BarChart, CartesianGrid, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from 'recharts';
import { Card } from '@/components/ui';

type Series = { bucket: string; value: number }[];
interface Props { range: string; data: { userGrowth: Series; postGrowth: Series; activeUsers: Series; engagement: Series; moderation: { created: Series; byStatus: { status: string; n: number }[] } } }
const fmt = (range: string) => (b: string) => { const d = new Date(b); return range === 'day' ? `${d.getHours()}h` : range === 'year' ? `${d.getMonth() + 1}/${d.getFullYear() % 100}` : `${d.getDate()}/${d.getMonth() + 1}`; };
const COLORS = ['#2563eb', '#16a34a', '#d97706', '#dc2626'];

function Line1({ title, series, range, color = '#2563eb' }: { title: string; series: Series; range: string; color?: string }) {
  return (
    <Card className="p-4">
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      <div className="h-56" role="img" aria-label={title}>
        <ResponsiveContainer><LineChart data={series}><CartesianGrid strokeDasharray="3 3" opacity={0.3} /><XAxis dataKey="bucket" tickFormatter={fmt(range)} fontSize={11} /><YAxis allowDecimals={false} fontSize={11} width={32} /><Tooltip labelFormatter={(l) => new Date(String(l)).toLocaleString('vi-VN')} /><Line type="monotone" dataKey="value" name={title} stroke={color} strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer>
      </div>
    </Card>
  );
}

export default function Charts({ data, range }: Props) {
  const status = data.moderation.byStatus.map((s) => ({ name: s.status, value: s.n }));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Line1 title="Người dùng mới" series={data.userGrowth} range={range} />
      <Line1 title="Bài viết mới" series={data.postGrowth} range={range} color="#16a34a" />
      <Line1 title="Mức độ tương tác (thích + bình luận + chia sẻ)" series={data.engagement} range={range} color="#d97706" />
      <Line1 title="Người dùng hoạt động (đăng nhập)" series={data.activeUsers} range={range} color="#7c3aed" />
      <Card className="p-4">
        <h2 className="mb-2 text-sm font-semibold">Báo cáo vi phạm theo thời gian</h2>
        <div className="h-56" role="img" aria-label="Báo cáo vi phạm"><ResponsiveContainer><BarChart data={data.moderation.created}><CartesianGrid strokeDasharray="3 3" opacity={0.3} /><XAxis dataKey="bucket" tickFormatter={fmt(range)} fontSize={11} /><YAxis allowDecimals={false} fontSize={11} width={32} /><Tooltip /><Bar dataKey="value" name="Báo cáo" fill="#dc2626" /></BarChart></ResponsiveContainer></div>
      </Card>
      <Card className="p-4">
        <h2 className="mb-2 text-sm font-semibold">Kiểm duyệt nội dung theo trạng thái</h2>
        {status.length === 0 ? <p className="py-16 text-center text-sm text-muted">Chưa có báo cáo trong kỳ.</p> : (
          <div className="h-56" role="img" aria-label="Trạng thái báo cáo"><ResponsiveContainer><PieChart><Pie data={status} dataKey="value" nameKey="name" label outerRadius={80}>{status.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div>
        )}
      </Card>
    </div>
  );
}
