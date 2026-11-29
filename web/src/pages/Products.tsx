import { useMemo, useState } from 'react';
import { Package, Plus, Pencil, Trash2, Download } from 'lucide-react';
import { useStore, uid } from '../lib/store';
import type { Product } from '../lib/types';
import { VAT_RATES } from '../lib/types';
import { rateLabel } from '../lib/calc';
import { fmt, fmtQty } from '../lib/money';
import { computeStock } from '../lib/stock';
import { downloadCsv } from '../lib/csv';
import { Badge, Button, Card, Empty, Field, Input, Modal, NumberInput, PageHeader, SearchInput, Select, matches, toast, useConfirm } from '../components/ui';

const blank = (): Product => ({ id: uid(), code: '', name: '', unit: 'Cái', category: '', salePrice: 0, costPrice: 0, vatRate: '10', openingStock: 0, minStock: 0 });

export default function Products() {
  const { products, vouchers, quotes, orders, upsert, remove } = useStore();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Product | null>(null);
  const confirm = useConfirm();
  const stock = useMemo(() => new Map(computeStock(products, vouchers).map((r) => [r.product.id, r])), [products, vouchers]);
  const list = products.filter((p) => matches(q, p.name, p.code, p.category));

  const save = () => {
    if (!edit) return;
    if (!edit.name.trim()) return toast.error('Vui lòng nhập tên hàng hoá');
    const code = edit.code.trim() || 'SP' + String(products.length + 1).padStart(4, '0');
    if (products.some((p) => p.code === code && p.id !== edit.id)) return toast.error('Mã hàng đã tồn tại');
    upsert('products', { ...edit, code });
    setEdit(null);
    toast.success('Đã lưu hàng hoá');
  };
  const del = async (p: Product) => {
    const used = vouchers.some((v) => v.lines.some((l) => l.productId === p.id)) || orders.some((o) => o.lines.some((l) => l.productId === p.id)) || quotes.some((o) => o.lines.some((l) => l.productId === p.id));
    if (used) return toast.error('Hàng hoá đã phát sinh chứng từ, không thể xoá');
    if (await confirm.ask(`Xoá hàng hoá "${p.name}"?`)) remove('products', p.id);
  };

  return (
    <div>
      <PageHeader title="Hàng hoá, dịch vụ" subtitle={`${products.length} mặt hàng`} icon={<Package size={20} />}
        actions={<>
          <Button icon={<Download size={16} />} onClick={() => downloadCsv('danh-muc-hang-hoa.csv', [['Mã', 'Tên', 'ĐVT', 'Nhóm', 'Giá bán', 'Giá vốn', 'Thuế suất', 'Tồn kho'], ...products.map((p) => [p.code, p.name, p.unit, p.category, p.salePrice, p.costPrice, rateLabel(p.vatRate), stock.get(p.id)?.qty ?? ''])])}>Xuất Excel</Button>
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEdit(blank())}>Thêm hàng hoá</Button>
        </>} />
      <Card pad={false} title={<SearchInput value={q} onChange={setQ} placeholder="Tìm theo tên, mã, nhóm..." />}>
        {list.length === 0 ? <Empty icon={<Package />} title="Chưa có hàng hoá" text="Thêm hàng hoá, dịch vụ để bắt đầu lập báo giá, đơn hàng." action={<Button variant="primary" onClick={() => setEdit(blank())}>Thêm hàng hoá</Button>} /> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Mã</th><th>Tên hàng hoá</th><th>Nhóm</th><th>ĐVT</th><th className="text-right">Giá bán</th><th className="text-right">Giá vốn BQ</th><th>VAT</th><th className="text-right">Tồn kho</th><th /></tr></thead>
              <tbody>
                {list.map((p) => {
                  const s = stock.get(p.id);
                  return (
                    <tr key={p.id}>
                      <td className="font-mono text-xs text-slate-500">{p.code}</td>
                      <td className="font-medium">{p.name}</td>
                      <td className="text-slate-500">{p.category}</td>
                      <td>{p.unit}</td>
                      <td className="text-right num">{fmt(p.salePrice)}</td>
                      <td className="text-right num text-slate-500">{p.isService ? '—' : fmt(s?.avgCost ?? p.costPrice)}</td>
                      <td><Badge color={p.vatRate === '8' ? 'violet' : 'gray'}>{rateLabel(p.vatRate)}</Badge></td>
                      <td className="text-right num">{p.isService ? <Badge>Dịch vụ</Badge> : <span className={s?.low ? 'font-semibold text-rose-600' : ''}>{fmtQty(s?.qty ?? 0)}</span>}</td>
                      <td className="whitespace-nowrap text-right">
                        <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => setEdit(p)} />
                        <Button size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => del(p)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit && products.some((p) => p.id === edit.id) ? 'Sửa hàng hoá' : 'Thêm hàng hoá'} wide
        footer={<><Button onClick={() => setEdit(null)}>Huỷ</Button><Button variant="primary" onClick={save}>Lưu</Button></>}>
        {edit && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Mã hàng" hint="Để trống để tự sinh"><Input value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value })} /></Field>
            <Field label="Tên hàng hoá, dịch vụ *"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus /></Field>
            <Field label="Đơn vị tính"><Input value={edit.unit} onChange={(e) => setEdit({ ...edit, unit: e.target.value })} /></Field>
            <Field label="Nhóm hàng"><Input value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} list="cats" /></Field>
            <datalist id="cats">{[...new Set(products.map((p) => p.category))].map((c) => <option key={c} value={c} />)}</datalist>
            <Field label="Giá bán (chưa VAT)"><NumberInput value={edit.salePrice} onChange={(n) => setEdit({ ...edit, salePrice: n })} /></Field>
            <Field label="Giá vốn / giá nhập"><NumberInput value={edit.costPrice} onChange={(n) => setEdit({ ...edit, costPrice: n })} /></Field>
            <Field label="Thuế suất GTGT">
              <Select value={edit.vatRate} onChange={(e) => setEdit({ ...edit, vatRate: e.target.value as Product['vatRate'] })}>
                {VAT_RATES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </Select>
            </Field>
            <Field label="Loại">
              <Select value={edit.isService ? 's' : 'g'} onChange={(e) => setEdit({ ...edit, isService: e.target.value === 's' })}>
                <option value="g">Hàng hoá (quản lý tồn kho)</option>
                <option value="s">Dịch vụ (không quản lý tồn kho)</option>
              </Select>
            </Field>
            {!edit.isService && <>
              <Field label="Tồn đầu kỳ"><NumberInput decimals={3} value={edit.openingStock} onChange={(n) => setEdit({ ...edit, openingStock: n })} /></Field>
              <Field label="Tồn tối thiểu (cảnh báo)"><NumberInput decimals={3} value={edit.minStock} onChange={(n) => setEdit({ ...edit, minStock: n })} /></Field>
            </>}
          </div>
        )}
      </Modal>
      {confirm.node}
    </div>
  );
}
