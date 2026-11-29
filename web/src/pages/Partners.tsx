import { useState } from 'react';
import { Users, Plus, Pencil, Trash2 } from 'lucide-react';
import { useStore, uid } from '../lib/store';
import type { Partner } from '../lib/types';
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, SearchInput, Select, Tabs, matches, toast, useConfirm } from '../components/ui';
import { fmt } from '../lib/money';

const blank = (type: Partner['type']): Partner => ({ id: uid(), type, code: '', name: '', taxCode: '', address: '', phone: '', email: '', contact: '' });
export const isValidTaxCode = (s: string) => !s || /^\d{10}(-\d{3})?$/.test(s) || /^\d{12}$/.test(s);

export default function Partners() {
  const { partners, invoices, orders, quotes, upsert, remove } = useStore();
  const [tab, setTab] = useState<'customer' | 'supplier'>('customer');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Partner | null>(null);
  const confirm = useConfirm();
  const list = partners.filter((p) => (p.type === tab || p.type === 'both') && matches(q, p.name, p.code, p.taxCode, p.phone));
  const revenue = (id: string) => invoices.filter((i) => i.partnerId === id && i.status !== 'cancelled' && i.status !== 'replaced').reduce((a, i) => a + i.total, 0);

  const save = () => {
    if (!edit) return;
    if (!edit.name.trim()) return toast.error('Vui lòng nhập tên');
    if (!isValidTaxCode(edit.taxCode.trim())) return toast.error('Mã số thuế không hợp lệ (10 số, 13 ký tự dạng 0123456789-001, hoặc 12 số CCCD)');
    const prefix = edit.type === 'supplier' ? 'NCC' : 'KH';
    const code = edit.code.trim() || prefix + String(partners.filter((p) => p.code.startsWith(prefix)).length + 1).padStart(3, '0');
    upsert('partners', { ...edit, code, taxCode: edit.taxCode.trim() });
    setEdit(null);
    toast.success('Đã lưu');
  };
  const del = async (p: Partner) => {
    if (invoices.some((i) => i.partnerId === p.id) || orders.some((o) => o.customerId === p.id) || quotes.some((o) => o.customerId === p.id)) return toast.error('Đối tác đã phát sinh chứng từ, không thể xoá');
    if (await confirm.ask(`Xoá "${p.name}"?`)) remove('partners', p.id);
  };

  return (
    <div>
      <PageHeader title="Khách hàng, nhà cung cấp" subtitle={`${partners.length} đối tác`} icon={<Users size={20} />}
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setEdit(blank(tab))}>Thêm {tab === 'customer' ? 'khách hàng' : 'nhà cung cấp'}</Button>} />
      <Card pad={false} title={<div className="flex flex-wrap items-center gap-3"><Tabs value={tab} onChange={setTab} items={[{ value: 'customer', label: 'Khách hàng' }, { value: 'supplier', label: 'Nhà cung cấp' }]} /><SearchInput value={q} onChange={setQ} placeholder="Tên, mã, MST, SĐT..." /></div>}>
        {list.length === 0 ? <Empty icon={<Users />} title="Chưa có dữ liệu" /> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Mã</th><th>Tên</th><th>Mã số thuế</th><th>Địa chỉ</th><th>Liên hệ</th><th className="text-right">{tab === 'customer' ? 'Doanh số' : 'Giá trị mua'}</th><th /></tr></thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id}>
                    <td className="font-mono text-xs text-slate-500">{p.code}</td>
                    <td className="font-medium">{p.name} {p.type === 'both' && <Badge color="violet">KH & NCC</Badge>}</td>
                    <td className="font-mono text-xs">{p.taxCode}</td>
                    <td className="max-w-xs truncate text-slate-500">{p.address}</td>
                    <td className="text-slate-600">{p.contact}{p.phone && <div className="text-xs text-slate-400">{p.phone}</div>}</td>
                    <td className="text-right num">{fmt(revenue(p.id))}</td>
                    <td className="whitespace-nowrap text-right">
                      <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => setEdit(p)} />
                      <Button size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => del(p)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Thông tin đối tác" wide footer={<><Button onClick={() => setEdit(null)}>Huỷ</Button><Button variant="primary" onClick={save}>Lưu</Button></>}>
        {edit && <PartnerForm value={edit} onChange={setEdit} />}
      </Modal>
      {confirm.node}
    </div>
  );
}

export function PartnerForm({ value: e, onChange }: { value: Partner; onChange: (p: Partner) => void }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field label="Loại">
        <Select value={e.type} onChange={(x) => onChange({ ...e, type: x.target.value as Partner['type'] })}>
          <option value="customer">Khách hàng</option><option value="supplier">Nhà cung cấp</option><option value="both">Cả hai</option>
        </Select>
      </Field>
      <Field label="Mã" hint="Để trống để tự sinh"><Input value={e.code} onChange={(x) => onChange({ ...e, code: x.target.value })} /></Field>
      <Field label="Tên đơn vị / cá nhân *" className="sm:col-span-2"><Input value={e.name} onChange={(x) => onChange({ ...e, name: x.target.value })} autoFocus /></Field>
      <Field label="Mã số thuế" hint={!isValidTaxCode(e.taxCode) ? <span className="text-rose-500">MST chưa đúng định dạng</span> : undefined}><Input value={e.taxCode} onChange={(x) => onChange({ ...e, taxCode: x.target.value })} /></Field>
      <Field label="Người liên hệ"><Input value={e.contact} onChange={(x) => onChange({ ...e, contact: x.target.value })} /></Field>
      <Field label="Địa chỉ" className="sm:col-span-2"><Input value={e.address} onChange={(x) => onChange({ ...e, address: x.target.value })} /></Field>
      <Field label="Điện thoại"><Input value={e.phone} onChange={(x) => onChange({ ...e, phone: x.target.value })} /></Field>
      <Field label="Email"><Input value={e.email} onChange={(x) => onChange({ ...e, email: x.target.value })} /></Field>
    </div>
  );
}
