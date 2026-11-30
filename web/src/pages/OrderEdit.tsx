import { useMemo, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ShoppingCart, Save, Trash2, ArrowLeft, Truck, Receipt, Wallet, CheckCircle2, Circle, FileText, Plus } from 'lucide-react';
import { useStore, uid } from '../lib/store';
import type { Order, OrderStatus, Payment } from '../lib/types';
import { fmtDate, today } from '../lib/period';
import { ORDER_STATUS } from '../lib/labels';
import { summarize } from '../lib/calc';
import { fmt, fmtQty } from '../lib/money';
import { computeStock } from '../lib/stock';
import LineEditor from '../components/LineEditor';
import PartnerSelect from '../components/PartnerSelect';
import { Badge, Button, Card, Field, Input, Modal, NumberInput, PageHeader, Select, cx, toast, useConfirm } from '../components/ui';

export default function OrderEdit() {
  const { id } = useParams();
  const nav = useNavigate();
  const store = useStore();
  const existing = store.orders.find((q) => q.id === id);
  const [o, setO] = useState<Order>(() => existing ?? { id: uid(), no: store.nextNo('DH', true), date: today(), customerId: '', lines: [], note: '', status: 'new', payments: [], createdAt: Date.now() });
  const [pay, setPay] = useState<Payment | null>(null);
  const confirm = useConfirm();
  const isNew = !existing;
  const cur = existing ?? o;
  const voucher = store.vouchers.find((v) => v.orderId === cur.id && v.kind === 'out');
  const invoice = store.invoices.find((i) => i.id === cur.invoiceId);
  const quote = store.quotes.find((q) => q.id === cur.quoteId);
  const locked = !!voucher || !!invoice || o.status === 'cancelled';
  const total = summarize(o.lines).total;
  const paid = (existing?.payments ?? o.payments).reduce((a, p) => a + p.amount, 0);
  const stock = useMemo(() => new Map(computeStock(store.products, store.vouchers).map((r) => [r.product.id, r.qty])), [store.products, store.vouchers]);

  const save = (silent = false): Order | undefined => {
    if (!o.customerId) { toast.error('Vui lòng chọn khách hàng'); return; }
    if (!o.lines.length) { toast.error('Đơn hàng chưa có hàng hoá'); return; }
    const latest = useStore.getState().orders.find((x) => x.id === o.id);
    const final = isNew ? { ...o, no: store.nextNo('DH') } : { ...o, payments: latest?.payments ?? o.payments, invoiceId: latest?.invoiceId, status: latest && latest.status !== o.status ? o.status : (latest?.status ?? o.status) };
    store.upsert('orders', final);
    setO(final);
    if (!silent) toast.success('Đã lưu đơn hàng ' + final.no);
    if (isNew) nav('/don-hang/' + final.id, { replace: true });
    return final;
  };
  const exportStock = async () => {
    const saved = save(true); if (!saved) return;
    const short = saved.lines.filter((l) => {
      const p = store.products.find((x) => x.id === l.productId);
      return p && !p.isService && (stock.get(p.id) ?? 0) < l.qty;
    });
    if (short.length && !(await confirm.ask(`Không đủ tồn kho: ${short.map((l) => `${l.name} (tồn ${fmtQty(stock.get(l.productId!) ?? 0)}, cần ${fmtQty(l.qty)})`).join('; ')}. Vẫn lập phiếu xuất kho?`))) return;
    const vid = useStore.getState().orderToVoucher(saved.id);
    if (!vid) return toast.error('Đơn hàng chỉ có dịch vụ, không cần xuất kho');
    toast.success('Đã lập phiếu xuất kho'); nav('/kho/xuat/' + vid);
  };
  const makeInvoice = () => {
    const saved = save(true); if (!saved) return;
    const iid = useStore.getState().orderToInvoice(saved.id);
    if (iid) { toast.success('Đã lập hoá đơn bán ra'); nav('/hoa-don/ban-ra/' + iid); }
  };
  const savePayment = () => {
    if (!pay || pay.amount <= 0) return toast.error('Số tiền phải lớn hơn 0');
    const latest = useStore.getState().orders.find((x) => x.id === o.id) ?? o;
    const payments = [...latest.payments.filter((p) => p.id !== pay.id), pay];
    const paidNew = payments.reduce((a, p) => a + p.amount, 0);
    const status: OrderStatus = paidNew >= total && voucher && invoice ? 'completed' : latest.status;
    const next = { ...latest, payments, status };
    store.upsert('orders', next); setO({ ...o, payments, status }); setPay(null);
    toast.success('Đã ghi nhận thanh toán');
  };

  const steps = [
    { label: 'Báo giá', done: !!quote, sub: quote ? <Link className="text-brand-600" to={'/bao-gia/' + quote.id}>{quote.no}</Link> : 'Không có', icon: FileText },
    { label: 'Đơn hàng', done: !isNew, sub: isNew ? 'Chưa lưu' : o.no, icon: ShoppingCart },
    { label: 'Xuất kho', done: !!voucher, sub: voucher ? <Link className="text-brand-600" to={'/kho/xuat/' + voucher.id}>{voucher.no}</Link> : 'Chưa xuất', icon: Truck },
    { label: 'Hoá đơn', done: !!invoice, sub: invoice ? <Link className="text-brand-600" to={'/hoa-don/ban-ra/' + invoice.id}>Số {invoice.number}</Link> : 'Chưa lập', icon: Receipt },
    { label: 'Thu tiền', done: total > 0 && paid >= total, sub: `${fmt(paid)} / ${fmt(total)}`, icon: Wallet },
  ];

  return (
    <div>
      <PageHeader title={isNew ? 'Tạo đơn hàng' : `Đơn hàng ${o.no}`} icon={<ShoppingCart size={20} />}
        subtitle={<span className="flex items-center gap-2"><Link to="/don-hang" className="inline-flex items-center gap-1 hover:text-brand-600"><ArrowLeft size={14} />Danh sách</Link><Badge color={ORDER_STATUS[cur.status].color}>{ORDER_STATUS[cur.status].label}</Badge></span>}
        actions={<>
          {!isNew && !locked && <Button variant="danger" icon={<Trash2 size={16} />} onClick={async () => { if (await confirm.ask('Xoá đơn hàng này?')) { store.remove('orders', o.id); nav('/don-hang'); } }}>Xoá</Button>}
          <Button icon={<Save size={16} />} onClick={() => save()}>Lưu</Button>
          {!voucher && o.status !== 'cancelled' && <Button icon={<Truck size={16} />} onClick={exportStock}>Lập phiếu xuất kho</Button>}
          {!invoice && o.status !== 'cancelled' && <Button variant="primary" icon={<Receipt size={16} />} onClick={makeInvoice}>Xuất hoá đơn</Button>}
          {!isNew && o.status !== 'cancelled' && <Button variant="success" icon={<Wallet size={16} />} onClick={() => setPay({ id: uid(), date: today(), amount: Math.max(0, total - paid), method: 'bank', note: '' })}>Thu tiền</Button>}
        </>} />

      <Card className="mb-4" pad={false}>
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-100 sm:grid-cols-5">
          {steps.map((s, i) => (
            <div key={i} className="flex items-center gap-3 bg-white p-3">
              <div className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-full', s.done ? 'bg-emerald-100 text-emerald-600' : 'bg-slate-100 text-slate-400')}>
                {s.done ? <CheckCircle2 size={18} /> : <Circle size={18} />}
              </div>
              <div className="min-w-0 text-sm"><div className="font-semibold text-slate-800">{s.label}</div><div className="truncate text-xs text-slate-500">{s.sub}</div></div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4">
        <Card title="Thông tin đơn hàng">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <Field label="Khách hàng *" className="md:col-span-2"><PartnerSelect value={o.customerId} onChange={(v) => setO({ ...o, customerId: v })} disabled={locked} /></Field>
            <Field label="Ngày đơn hàng"><Input type="date" value={o.date} onChange={(e) => setO({ ...o, date: e.target.value })} disabled={locked} /></Field>
            <Field label="Trạng thái">
              <Select value={o.status} onChange={(e) => setO({ ...o, status: e.target.value as OrderStatus })}>
                {Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>
            </Field>
            <Field label="Ghi chú" className="md:col-span-4"><Input value={o.note} onChange={(e) => setO({ ...o, note: e.target.value })} placeholder="Địa chỉ giao hàng, thời gian giao..." /></Field>
          </div>
        </Card>
        <Card title="Hàng hoá, dịch vụ" actions={locked && <span className="text-xs text-slate-500">Đã xuất kho/hoá đơn – khoá chỉnh sửa dòng hàng</span>}>
          <LineEditor lines={o.lines} onChange={(lines) => setO({ ...o, lines })} readOnly={locked} />
        </Card>
        {!isNew && (
          <Card title="Lịch sử thanh toán" actions={o.status !== 'cancelled' && <Button size="sm" icon={<Plus size={14} />} onClick={() => setPay({ id: uid(), date: today(), amount: Math.max(0, total - paid), method: 'bank', note: '' })}>Thêm</Button>}>
            {(existing?.payments ?? []).length === 0 ? <div className="text-sm text-slate-400">Chưa có thanh toán.</div> : (
              <table className="tbl"><thead><tr><th>Ngày</th><th>Hình thức</th><th>Ghi chú</th><th className="text-right">Số tiền</th><th /></tr></thead>
                <tbody>{existing!.payments.map((p) => (
                  <tr key={p.id}><td>{fmtDate(p.date)}</td><td>{p.method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'}</td><td>{p.note}</td><td className="text-right num font-medium">{fmt(p.amount)}</td>
                    <td className="text-right"><Button size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => { const payments = existing!.payments.filter((x) => x.id !== p.id); store.upsert('orders', { ...existing!, payments }); setO({ ...o, payments }); }} /></td></tr>
                ))}</tbody>
                <tfoot><tr><td colSpan={3} className="text-right font-semibold">Đã thu / còn lại</td><td className="text-right num font-semibold">{fmt(paid)} / <span className={total - paid > 0 ? 'text-amber-600' : 'text-emerald-600'}>{fmt(total - paid)}</span></td><td /></tr></tfoot>
              </table>
            )}
          </Card>
        )}
      </div>

      <Modal open={!!pay} onClose={() => setPay(null)} title="Ghi nhận thanh toán" footer={<><Button onClick={() => setPay(null)}>Huỷ</Button><Button variant="primary" onClick={savePayment}>Lưu</Button></>}>
        {pay && <div className="grid gap-3">
          <Field label="Ngày"><Input type="date" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></Field>
          <Field label="Số tiền"><NumberInput value={pay.amount} onChange={(n) => setPay({ ...pay, amount: n })} /></Field>
          <Field label="Hình thức"><Select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value as Payment['method'] })}><option value="bank">Chuyển khoản</option><option value="cash">Tiền mặt</option></Select></Field>
          <Field label="Ghi chú"><Input value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} /></Field>
        </div>}
      </Modal>
      {confirm.node}
    </div>
  );
}
