import { useEffect, useState } from 'react';
import { KeyRound, Plus, UserCog } from 'lucide-react';
import { api, roleLabel, useAuth, type Role, type User } from '../lib/api';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, toast } from '../components/ui';

type Form = { id?: number; username: string; fullName: string; role: Role; active: boolean; password: string };
const blank: Form = { username: '', fullName: '', role: 'staff', active: true, password: '' };

export default function UsersPage() {
  const self = useAuth((s) => s.user)!;
  const [list, setList] = useState<User[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [pw, setPw] = useState<{ old: string; new: string } | null>(null);
  const isAdmin = self.role === 'admin';
  const load = () => isAdmin && api<User[]>('/users').then(setList).catch((e) => toast.error(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line

  const save = async () => {
    if (!form) return;
    try {
      if (form.id) {
        const body: Record<string, unknown> = { fullName: form.fullName, role: form.role, active: form.active };
        if (form.password) body.password = form.password;
        await api('/users/' + form.id, { method: 'PATCH', json: body });
      } else await api('/users', { method: 'POST', json: form });
      toast.success('Đã lưu người dùng'); setForm(null); load();
    } catch (e) { toast.error((e as Error).message); }
  };
  const changePw = async () => {
    if (!pw) return;
    try { await api('/auth/password', { method: 'POST', json: pw }); toast.success('Đã đổi mật khẩu'); setPw(null); }
    catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div>
      <PageHeader title="Người dùng" subtitle="Tài khoản đăng nhập và phân quyền" icon={<UserCog size={20} />}
        actions={<>
          <Button icon={<KeyRound size={16} />} onClick={() => setPw({ old: '', new: '' })}>Đổi mật khẩu của tôi</Button>
          {isAdmin && <Button variant="primary" icon={<Plus size={16} />} onClick={() => setForm({ ...blank })}>Thêm người dùng</Button>}
        </>} />
      {isAdmin ? (
        <Card pad={false}>
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-100 text-left text-xs uppercase text-slate-500"><th className="px-4 py-3">Tên đăng nhập</th><th className="px-4 py-3">Họ tên</th><th className="px-4 py-3">Vai trò</th><th className="px-4 py-3">Trạng thái</th><th /></tr></thead>
            <tbody>
              {list.map((u) => (
                <tr key={u.id} className="border-b border-slate-50">
                  <td className="px-4 py-3 font-medium">{u.username}</td>
                  <td className="px-4 py-3">{u.fullName}</td>
                  <td className="px-4 py-3"><Badge color={u.role === 'admin' ? 'violet' : u.role === 'staff' ? 'blue' : 'gray'}>{roleLabel[u.role]}</Badge></td>
                  <td className="px-4 py-3">{u.active ? <Badge color="green">Hoạt động</Badge> : <Badge color="red">Đã khoá</Badge>}</td>
                  <td className="px-4 py-3 text-right"><Button size="sm" onClick={() => setForm({ ...u, password: '' })}>Sửa</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : <Card><p className="text-sm text-slate-600">Bạn đang đăng nhập với vai trò <b>{roleLabel[self.role]}</b>. Chỉ quản trị viên được quản lý tài khoản.</p></Card>}
      <Card className="mt-4" title="Vai trò">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li><b>Quản trị</b>: toàn quyền, sửa Cài đặt, quản lý người dùng, khôi phục dữ liệu.</li>
          <li><b>Nhân viên</b>: tạo, sửa báo giá, đơn hàng, phiếu kho, hoá đơn.</li>
          <li><b>Chỉ xem</b>: xem và in, không sửa được dữ liệu.</li>
        </ul>
      </Card>

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Sửa người dùng' : 'Thêm người dùng'}
        footer={<><Button onClick={() => setForm(null)}>Huỷ</Button><Button variant="primary" onClick={save}>Lưu</Button></>}>
        {form && (
          <div className="grid gap-3">
            <Field label="Tên đăng nhập"><Input value={form.username} disabled={!!form.id} onChange={(e) => setForm({ ...form, username: e.target.value })} /></Field>
            <Field label="Họ tên"><Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
            <Field label="Vai trò">
              <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                {(Object.keys(roleLabel) as Role[]).map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
              </Select>
            </Field>
            {form.id && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Cho phép đăng nhập</label>
            )}
            <Field label={form.id ? 'Đặt lại mật khẩu (để trống nếu không đổi)' : 'Mật khẩu (ít nhất 8 ký tự)'}>
              <Input type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </Field>
          </div>
        )}
      </Modal>
      <Modal open={!!pw} onClose={() => setPw(null)} title="Đổi mật khẩu"
        footer={<><Button onClick={() => setPw(null)}>Huỷ</Button><Button variant="primary" onClick={changePw}>Đổi mật khẩu</Button></>}>
        {pw && (
          <div className="grid gap-3">
            <Field label="Mật khẩu hiện tại"><Input type="password" autoComplete="current-password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} /></Field>
            <Field label="Mật khẩu mới (ít nhất 8 ký tự)"><Input type="password" autoComplete="new-password" value={pw.new} onChange={(e) => setPw({ ...pw, new: e.target.value })} /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
