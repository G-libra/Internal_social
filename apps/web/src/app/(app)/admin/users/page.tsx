'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { dateOnly } from '@/lib/format';
import { hasScope } from '@/lib/perm';
import type { DeptNode, UserProfile } from '@/lib/types';
import { Avatar, Badge, Button, Card, Field, Input, Modal, Select, Skeleton } from '@/components/ui';
import { useDebounced } from '@/components/user-picker';
import { useAuth } from '@/stores/auth';
import { toast } from '@/stores/ui';

interface Row extends UserProfile { roles: string[]; lastLoginAt: string | null }
interface Page { items: Row[]; total: number; page: number; pageSize: number }
const ROLES = ['SUPER_ADMIN', 'ADMIN', 'MODERATOR', 'DEPARTMENT_MANAGER', 'GROUP_ADMIN', 'EMPLOYEE'];
const STATUS_TONE = { ACTIVE: 'ok', PENDING: 'warn', INACTIVE: 'muted', LOCKED: 'danger', SUSPENDED: 'danger' } as const;
const flat = (n: DeptNode[]): DeptNode[] => n.flatMap((d) => [d, ...flat(d.children)]);

export default function AdminUsers() {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const canAll = hasScope(me, 'USER_UPDATE', 'ALL');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [dept, setDept] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q.trim());
  const depts = useQuery({ queryKey: ['dept-tree'], queryFn: () => api<DeptNode[]>('/departments/tree') });
  const list = useQuery({ queryKey: ['admin-users', dq, status, dept, page], queryFn: () => api<Page>('/admin/users', { query: { q: dq || undefined, status: status || undefined, departmentId: dept || undefined, page, pageSize: 20 } }), placeholderData: (p) => p });
  const [create, setCreate] = useState(false);
  const [f, setF] = useState({ employeeId: '', email: '', fullName: '', phone: '', departmentId: '', position: '' });
  const [rolesFor, setRolesFor] = useState<Row | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const csv = useRef<HTMLInputElement>(null);
  const [report, setReport] = useState<{ created: number; skipped: number; errors: { row: number; message: string }[] } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-users'] });
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); await refresh(); } catch (e) { toast.error(errorMessage(e)); } };
  async function createUser() {
    await act(() => api('/users', { body: { ...f, phone: f.phone || undefined, departmentId: f.departmentId || undefined, position: f.position || undefined } }), 'Đã tạo người dùng; email kích hoạt đã được gửi');
    setCreate(false); setF({ employeeId: '', email: '', fullName: '', phone: '', departmentId: '', position: '' });
  }
  async function importCsv() {
    const file = csv.current?.files?.[0]; if (!file) return;
    try { const form = new FormData(); form.append('file', file); setReport(await api('/users/import', { form })); await refresh(); } catch (e) { toast.error(errorMessage(e)); } finally { if (csv.current) csv.current.value = ''; }
  }
  const data = list.data;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-semibold">Quản lý người dùng</h1>
        <div className="flex gap-2"><input ref={csv} type="file" accept=".csv,text/csv" hidden onChange={() => void importCsv()} /><Button variant="secondary" onClick={() => csv.current?.click()}>Import CSV</Button><Button onClick={() => setCreate(true)}>Thêm người dùng</Button></div></div>
      <div className="flex flex-col gap-2 sm:flex-row"><Input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Tìm theo tên, email, mã nhân viên…" aria-label="Tìm người dùng" />
        <Select aria-label="Trạng thái" className="sm:w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Mọi trạng thái</option>{Object.keys(STATUS_TONE).map((s) => <option key={s}>{s}</option>)}</Select>
        <Select aria-label="Phòng ban" className="sm:w-56" value={dept} onChange={(e) => { setDept(e.target.value); setPage(1); }}><option value="">Mọi phòng ban</option>{flat(depts.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></div>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-line text-left text-xs text-muted"><tr><th className="p-3">Nhân viên</th><th>Mã</th><th>Phòng ban</th><th>Vai trò</th><th>Trạng thái</th><th>Đăng nhập gần nhất</th><th className="pr-3 text-right">Thao tác</th></tr></thead>
          <tbody>
            {list.isPending && <tr><td colSpan={7} className="p-4"><Skeleton className="h-24" /></td></tr>}
            {data?.items.map((u) => (
              <tr key={u.id} className="border-b border-line last:border-0">
                <td className="p-3"><div className="flex items-center gap-2"><Avatar name={u.fullName} src={u.avatarUrl} size={32} /><span><b className="block">{u.fullName}</b><span className="text-xs text-muted">{u.email}</span></span></div></td>
                <td>{u.employeeId}</td><td>{u.department?.name}</td><td><div className="flex flex-wrap gap-1">{u.roles.map((r) => <Badge key={r} tone={r === 'EMPLOYEE' ? 'muted' : 'primary'}>{r}</Badge>)}</div></td>
                <td><Badge tone={STATUS_TONE[u.status as keyof typeof STATUS_TONE] ?? 'muted'}>{u.status}</Badge></td><td>{u.lastLoginAt ? dateOnly(u.lastLoginAt) : '—'}</td>
                <td className="pr-3"><div className="flex flex-wrap justify-end gap-1">
                  {u.status === 'LOCKED' || u.status === 'INACTIVE' || u.status === 'SUSPENDED' ? <Button size="sm" variant="secondary" onClick={() => void act(() => api(`/users/${u.id}/unlock`, { body: {} }), 'Đã mở khóa')}>Mở khóa</Button> : <Button size="sm" variant="secondary" onClick={() => window.confirm(`Khóa tài khoản ${u.fullName}?`) && void act(() => api(`/users/${u.id}/lock`, { body: {} }), 'Đã khóa')}>Khóa</Button>}
                  {u.status === 'ACTIVE' && <Button size="sm" variant="ghost" onClick={() => window.confirm(`Vô hiệu hóa ${u.fullName}?`) && void act(() => api(`/users/${u.id}/disable`, { body: {} }), 'Đã vô hiệu hóa')}>Vô hiệu</Button>}
                  <Button size="sm" variant="ghost" onClick={() => void act(() => api(`/users/${u.id}/reset-password`, { body: {} }), 'Đã gửi email đặt lại mật khẩu')}>Reset MK</Button>
                  {canAll && <Button size="sm" variant="ghost" onClick={() => { setRolesFor(u); setPicked(u.roles); }}>Vai trò</Button>}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.items.length === 0 && <p className="p-6 text-center text-muted">Không có người dùng phù hợp.</p>}
      </Card>
      {data && <div className="flex items-center justify-between text-sm text-muted"><span>{data.total} người dùng</span><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</Button><span className="self-center">Trang {page}/{Math.max(1, Math.ceil(data.total / data.pageSize))}</span><Button size="sm" variant="secondary" disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Sau</Button></div></div>}

      <Modal open={create} onClose={() => setCreate(false)} title="Thêm người dùng">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Mã nhân viên"><Input value={f.employeeId} onChange={(e) => setF({ ...f, employeeId: e.target.value })} /></Field><Field label="Họ tên"><Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field></div>
          <Field label="Email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Phòng ban"><Select value={f.departmentId} onChange={(e) => setF({ ...f, departmentId: e.target.value })}><option value="">—</option>{flat(depts.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field><Field label="Chức vụ"><Input value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} /></Field></div>
          <p className="text-xs text-muted">Người dùng nhận email để tự đặt mật khẩu; tài khoản kích hoạt khi họ hoàn tất.</p>
          <div className="flex justify-end"><Button disabled={!f.employeeId || !f.fullName || !f.email} onClick={() => void createUser()}>Tạo</Button></div>
        </div>
      </Modal>
      <Modal open={!!rolesFor} onClose={() => setRolesFor(null)} title={`Vai trò của ${rolesFor?.fullName ?? ''}`}>
        <div className="space-y-2">{ROLES.map((r) => <label key={r} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={r === 'EMPLOYEE'} checked={picked.includes(r)} onChange={(e) => setPicked(e.target.checked ? [...picked, r] : picked.filter((x) => x !== r))} />{r}</label>)}
          <div className="flex justify-end"><Button onClick={() => void act(() => api(`/users/${rolesFor!.id}/roles`, { method: 'PUT', body: { roleCodes: picked } }), 'Đã cập nhật vai trò').then(() => setRolesFor(null))}>Lưu</Button></div></div>
      </Modal>
      <Modal open={!!report} onClose={() => setReport(null)} title="Kết quả import">
        <p className="text-sm">Đã tạo <b>{report?.created}</b>, bỏ qua <b>{report?.skipped}</b>, lỗi <b>{report?.errors.length}</b>.</p>
        <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto text-xs text-danger">{report?.errors.map((e, i) => <li key={i}>Dòng {e.row}: {e.message}</li>)}</ul>
        <p className="mt-3 text-xs text-muted">Cột CSV: employee_id, email, full_name, phone, department_code, position, join_date (YYYY-MM-DD). Với Excel: Lưu dưới dạng CSV UTF-8.</p>
      </Modal>
    </>
  );
}
