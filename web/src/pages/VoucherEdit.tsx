import { useMemo, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { Warehouse, Save, Printer, Trash2, ArrowLeft } from 'lucide-react';
import { useStore, uid } from '../lib/store';
import type { StockVoucher } from '../lib/types';
import { today } from '../lib/period';
import { computeStock } from '../lib/stock';
import { fmt, fmtQty } from '../lib/money';
import PartnerSelect from '../components/PartnerSelect';
import { ProductPicker } from '../components/LineEditor';
import { Button, Card, Field, Input, NumberInput, PageHeader, toast, useConfirm } from '../components/ui';

export default function VoucherEdit() {
  const { kind: k, id } = useParams();
  const kind = k === 'nhap' ? 'in' : 'out';
  const nav = useNavigate();
  const store = useStore();
  const existing = store.vouchers.find((v) => v.id === id);
  const prefix = kind === 'in' ? 'PN' : 'PX';
  const [v, setV] = useState<StockVoucher>(() => existing ?? { id: uid(), kind, no: store.nextNo(prefix, true), date: today(), partnerId: '', receiver: '', reason: kind === 'in' ? 'Nhập kho mua hàng' : 'Xuất kho bán hàng', warehouse: 'Kho chính', lines: [], createdAt: Date.now() });
  const confirm = useConfirm();
  const isNew = !existing;
  const stockRows = useMemo(() => new Map(computeStock(store.products, store.vouchers.filter((x) => x.id !== v.id)).map((r) => [r.product.id, r])), [store.products, store.vouchers, v.id]);
  const title = kind === 'in' ? 'Phiếu nhập kho' : 'Phiếu xuất kho';

  const add = (pid: string) => {
    const p = store.products.find((x) => x.id === pid);
    if (!p) return;
    if (p.isService) return toast.error('Dịch vụ không quản lý tồn kho');
    const ex = v.lines.find((l) => l.productId === pid);
    if (ex) return setV({ ...v, lines: v.lines.map((l) => (l.id === ex.id ? { ...l, qty: l.qty + 1 } : l)) });
    setV({ ...v, lines: [...v.lines, { id: uid(), productId: p.id, name: p.name, unit: p.unit, qty: 1, price: kind === 'in' ? p.costPrice : 0 }] });
  };
  const save = () => {
    if (!v.lines.length) return toast.error('Phiếu chưa có hàng hoá');
    if (v.lines.some((l) => l.qty <= 0)) return toast.error('Số lượng phải lớn hơn 0');
    const final = isNew ? { ...v, no: store.nextNo(prefix) } : v;
    store.upsert('vouchers', final);
    setV(final);
    toast.success('Đã lưu ' + title.toLowerCase() + ' ' + final.no);
    if (isNew) nav(`/kho/${k}/${final.id}`, { replace: true });
  };
  const total = v.lines.reduce((a, l) => a + Math.round(l.qty * (kind === 'in' ? l.price : stockRows.get(l.productId)?.avgCost ?? 0)), 0);

  return (
    <div>
      <PageHeader title={isNew ? `Lập ${title.toLowerCase()}` : `${title} ${v.no}`} icon={<Warehouse size={20} />}
        subtitle={<Link to={`/kho?tab=${k}`} className="inline-flex items-center gap-1 hover:text-brand-600"><ArrowLeft size={14} />Kho hàng</Link>}
        actions={<>
          {!isNew && <Button variant="danger" icon={<Trash2 size={16} />} onClick={async () => { if (await confirm.ask('Xoá phiếu này? Tồn kho sẽ được tính lại.')) { store.remove('vouchers', v.id); nav('/kho?tab=' + k); } }}>Xoá</Button>}
          {!isNew && <Button icon={<Printer size={16} />} onClick={() => nav(`/in/${kind === 'in' ? 'phieu-nhap' : 'phieu-xuat'}/${v.id}`)}>In phiếu (mẫu {kind === 'in' ? '01' : '02'}-VT)</Button>}
          <Button variant="primary" icon={<Save size={16} />} onClick={save}>Lưu phiếu</Button>
        </>} />
      <div className="grid gap-4">
        <Card title="Thông tin phiếu">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <Field label={kind === 'in' ? 'Nhà cung cấp' : 'Khách hàng'} className="md:col-span-2"><PartnerSelect kind={kind === 'in' ? 'supplier' : 'customer'} value={v.partnerId} onChange={(x) => setV({ ...v, partnerId: x })} /></Field>
            <Field label="Ngày"><Input type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} /></Field>
            <Field label="Kho"><Input value={v.warehouse} onChange={(e) => setV({ ...v, warehouse: e.target.value })} /></Field>
            <Field label={kind === 'in' ? 'Người giao hàng' : 'Người nhận hàng'}><Input value={v.receiver} onChange={(e) => setV({ ...v, receiver: e.target.value })} /></Field>
            <Field label="Lý do" className="md:col-span-3"><Input value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} /></Field>
          </div>
        </Card>
        <Card title="Hàng hoá">
          <div className="mb-3"><ProductPicker onPick={add} /></div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="tbl min-w-[720px]">
              <thead><tr><th className="w-10">#</th><th>Tên hàng</th><th>ĐVT</th>{kind === 'out' && <th className="text-right">Tồn hiện tại</th>}<th className="w-28 text-right">Số lượng</th><th className="w-36 text-right">{kind === 'in' ? 'Đơn giá nhập' : 'Giá vốn BQ'}</th><th className="text-right">Thành tiền</th><th className="w-10" /></tr></thead>
              <tbody>
                {v.lines.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-slate-400">Chưa có hàng hoá</td></tr>}
                {v.lines.map((l, i) => {
                  const s = stockRows.get(l.productId);
                  const price = kind === 'in' ? l.price : s?.avgCost ?? 0;
                  return (
                    <tr key={l.id}>
                      <td className="text-slate-400">{i + 1}</td><td className="font-medium">{l.name}</td><td>{l.unit}</td>
                      {kind === 'out' && <td className={'text-right num ' + ((s?.qty ?? 0) < l.qty ? 'font-semibold text-rose-600' : 'text-slate-500')}>{fmtQty(s?.qty ?? 0)}</td>}
                      <td><NumberInput cell decimals={3} value={l.qty} onChange={(n) => setV({ ...v, lines: v.lines.map((x) => (x.id === l.id ? { ...x, qty: n } : x)) })} /></td>
                      <td className="text-right num">{kind === 'in' ? <NumberInput cell value={l.price} onChange={(n) => setV({ ...v, lines: v.lines.map((x) => (x.id === l.id ? { ...x, price: n } : x)) })} /> : fmt(price)}</td>
                      <td className="text-right num font-medium">{fmt(Math.round(l.qty * price))}</td>
                      <td><Button size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => setV({ ...v, lines: v.lines.filter((x) => x.id !== l.id) })} /></td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr><td colSpan={kind === 'out' ? 6 : 5} className="text-right font-semibold">Tổng cộng</td><td className="text-right num font-bold">{fmt(total)}</td><td /></tr></tfoot>
            </table>
          </div>
        </Card>
      </div>
      {confirm.node}
    </div>
  );
}
