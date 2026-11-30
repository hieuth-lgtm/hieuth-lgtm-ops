import { useState } from 'react';
import { useNavigate, useParams, Link, useLocation } from 'react-router-dom';
import { FileOutput, FileInput, Save, Trash2, ArrowLeft, Printer, PackagePlus, Replace, PencilLine, Ban, AlertTriangle, FileDown } from 'lucide-react';
import { fileUrl } from '../lib/api';
import { useStore, uid, buildInvoiceTotals } from '../lib/store';
import type { Invoice, InvoiceStatus } from '../lib/types';
import { today, fmtDate } from '../lib/period';
import { INVOICE_STATUS } from '../lib/labels';
import { rateLabel } from '../lib/calc';
import { fmt, moneyToWords } from '../lib/money';
import LineEditor from '../components/LineEditor';
import { Badge, Button, Card, Field, Input, PageHeader, Select, toast, useConfirm } from '../components/ui';
import { isValidTaxCode } from './Partners';

export default function InvoiceEdit() {
  const { dir, id } = useParams();
  const direction: 'in' | 'out' = dir === 'mua-vao' ? 'in' : 'out';
  const nav = useNavigate();
  const store = useStore();
  const existing = store.invoices.find((i) => i.id === id);
  const c = store.settings.company;
  const loc = useLocation();
  const [inv, setInv] = useState<Invoice>(() => existing ?? (loc.state as { draft?: Invoice } | null)?.draft ?? {
    id: uid(), direction, form: direction === 'out' ? c.invoiceForm : '1', series: direction === 'out' ? c.invoiceSeries : '', number: direction === 'out' ? store.nextNo('HD', true).replace('HD', '') : '',
    date: today(), partnerName: '', partnerTaxCode: '', partnerAddress: '', paymentMethod: 'TM/CK', lines: [], summary: [], totalBase: 0, totalVat: 0, total: 0,
    status: 'valid', kind: 'original', deductible: true, source: 'manual', note: '', createdAt: Date.now(),
  });
  const confirm = useConfirm();
  const isNew = !existing;
  const isXml = inv.source === 'xml';
  const order = store.orders.find((o) => o.id === inv.orderId);
  const stockIn = store.vouchers.find((v) => v.invoiceId === inv.id);
  const kindPartners = store.partners.filter((p) => (direction === 'in' ? p.type !== 'customer' : p.type !== 'supplier'));
  const calc = buildInvoiceTotals(inv);
  const cashWarn = direction === 'in' && inv.deductible && calc.total >= 5_000_000 && inv.paymentMethod === 'TM';

  const save = () => {
    if (!inv.number.trim()) return toast.error('Vui lòng nhập số hoá đơn');
    if (!inv.partnerName.trim()) return toast.error('Vui lòng nhập tên ' + (direction === 'in' ? 'người bán' : 'người mua'));
    if (!isValidTaxCode(inv.partnerTaxCode.trim())) return toast.error('Mã số thuế không hợp lệ');
    if (!inv.lines.length && !isXml) return toast.error('Hoá đơn chưa có hàng hoá, dịch vụ');
    const dup = store.invoices.find((x) => x.id !== inv.id && x.direction === direction && x.series === inv.series && x.number === inv.number && x.form === inv.form && (direction === 'out' || x.partnerTaxCode === inv.partnerTaxCode));
    if (dup) return toast.error('Trùng ký hiệu và số hoá đơn đã có');
    let num = inv.number;
    if (isNew && direction === 'out' && inv.number === store.nextNo('HD', true).replace('HD', '')) num = store.nextNo('HD').replace('HD', '');
    const final = buildInvoiceTotals({ ...inv, number: num, partnerTaxCode: inv.partnerTaxCode.trim() });
    store.upsert('invoices', final);
    if (final.relatedId && final.kind !== 'original') {
      const orig = useStore.getState().invoices.find((x) => x.id === final.relatedId);
      if (orig) store.upsert('invoices', { ...orig, status: final.kind === 'replacement' ? 'replaced' : 'adjusted' });
    }
    setInv(final);
    toast.success('Đã lưu hoá đơn');
    if (isNew) nav(`/hoa-don/${dir}/${final.id}`, { replace: true });
  };
  const derive = (kind: 'adjustment' | 'replacement') => {
    const base = existing ?? inv;
    const draft: Invoice = {
      ...base, id: uid(), kind, relatedId: base.id, relatedNo: `${base.form}${base.series} số ${base.number} ngày ${fmtDate(base.date)}`,
      number: direction === 'out' ? store.nextNo('HD', true).replace('HD', '') : '', date: today(), status: 'valid', source: 'manual',
      lines: kind === 'adjustment' ? [] : base.lines.map((l) => ({ ...l, id: uid() })), orderId: undefined,
      note: kind === 'adjustment' ? 'Điều chỉnh tăng/giảm cho hoá đơn ' + base.number + ' (ghi số âm nếu điều chỉnh giảm)' : 'Thay thế cho hoá đơn ' + base.number, createdAt: Date.now(),
    };
    nav(`/hoa-don/${dir}/moi`, { state: { draft } });
    toast.info(kind === 'adjustment' ? 'Nhập các dòng điều chỉnh (số lượng/đơn giá âm để điều chỉnh giảm), sau đó Lưu' : 'Sửa nội dung hoá đơn thay thế rồi Lưu. Hoá đơn gốc sẽ chuyển sang "Bị thay thế".');
  };
  const pickPartner = (pid: string) => {
    const p = store.partners.find((x) => x.id === pid);
    if (p) setInv({ ...inv, partnerId: p.id, partnerName: p.name, partnerTaxCode: p.taxCode, partnerAddress: p.address, buyerName: p.contact });
    else setInv({ ...inv, partnerId: undefined });
  };

  return (
    <div>
      <PageHeader title={isNew ? (inv.kind === 'adjustment' ? 'Lập hoá đơn điều chỉnh' : inv.kind === 'replacement' ? 'Lập hoá đơn thay thế' : `Thêm hoá đơn ${direction === 'out' ? 'bán ra' : 'mua vào'}`) : `Hoá đơn số ${inv.number}`}
        icon={direction === 'out' ? <FileOutput size={20} /> : <FileInput size={20} />}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Link to={`/hoa-don/${dir}`} className="inline-flex items-center gap-1 hover:text-brand-600"><ArrowLeft size={14} />Danh sách</Link>
          {!isNew && <Badge color={INVOICE_STATUS[inv.status].color}>{INVOICE_STATUS[inv.status].label}</Badge>}
          {isXml && <Badge color="blue">Nhập từ XML</Badge>}
          {order && <Link to={'/don-hang/' + order.id}><Badge color="violet">Đơn hàng {order.no}</Badge></Link>}</span>}
        actions={<>
          {inv.fileKey && <a href={fileUrl(inv.fileKey)}><Button icon={<FileDown size={16} />}>File XML gốc</Button></a>}
          {!isNew && <Button variant="danger" icon={<Trash2 size={16} />} onClick={async () => {
            if (!(await confirm.ask('Xoá hoá đơn khỏi sổ? (Nếu hoá đơn đã phát hành, nên dùng chức năng Huỷ/Thay thế thay vì xoá)'))) return;
            store.remove('invoices', inv.id);
            if (order) store.upsert('orders', { ...order, invoiceId: undefined });
            nav('/hoa-don/' + dir);
          }}>Xoá</Button>}
          {!isNew && inv.status === 'valid' && <>
            <Button icon={<PencilLine size={16} />} onClick={() => derive('adjustment')}>Điều chỉnh</Button>
            <Button icon={<Replace size={16} />} onClick={() => derive('replacement')}>Thay thế</Button>
            <Button icon={<Ban size={16} />} onClick={async () => { if (await confirm.ask('Đánh dấu hoá đơn đã huỷ? Hoá đơn huỷ sẽ không được tính vào tờ khai thuế.')) { const x = { ...inv, status: 'cancelled' as InvoiceStatus }; store.upsert('invoices', x); setInv(x); } }}>Huỷ HĐ</Button>
          </>}
          {!isNew && direction === 'out' && <Button icon={<Printer size={16} />} onClick={() => nav('/in/hoa-don/' + inv.id)}>Xem bản thể hiện</Button>}
          {!isNew && direction === 'in' && (stockIn ? <Button icon={<PackagePlus size={16} />} onClick={() => nav(`/kho/${stockIn.kind === 'in' ? 'nhap' : 'xuat'}/` + stockIn.id)}>{stockIn.kind === 'in' ? 'Phiếu nhập' : 'Phiếu xuất trả'} {stockIn.no}</Button>
            : <Button icon={<PackagePlus size={16} />} onClick={() => {
              const st = useStore.getState();
              const vid = st.invoiceToStockIn(inv.id);
              if (!vid) return toast.error('Hoá đơn chỉ có dịch vụ, không cần nhập kho');
              const v = useStore.getState().vouchers.find((x) => x.id === vid)!;
              toast.success(v.kind === 'in' ? 'Đã lập phiếu nhập kho ' + v.no : 'Đã lập phiếu xuất trả hàng ' + v.no);
              nav(`/kho/${v.kind === 'in' ? 'nhap' : 'xuat'}/` + vid);
            }}>{inv.total < 0 ? 'Lập phiếu xuất trả hàng' : 'Lập phiếu nhập kho'}</Button>)}
          <Button variant="primary" icon={<Save size={16} />} onClick={save}>Lưu</Button>
        </>} />

      {cashWarn && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <div>Hoá đơn từ 5.000.000 ₫ trở lên thanh toán bằng tiền mặt <b>không đủ điều kiện khấu trừ thuế GTGT đầu vào</b> (Luật thuế GTGT số 48/2024/QH15, hiệu lực từ 01/7/2025). Hãy đổi hình thức thanh toán sang chuyển khoản hoặc bỏ chọn "Được khấu trừ".</div>
        </div>
      )}

      <div className="grid gap-4">
        <Card title="Thông tin hoá đơn">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
            <Field label="Ký hiệu mẫu số"><Input value={inv.form} onChange={(e) => setInv({ ...inv, form: e.target.value })} /></Field>
            <Field label="Ký hiệu hoá đơn"><Input value={inv.series} onChange={(e) => setInv({ ...inv, series: e.target.value.toUpperCase() })} placeholder="C26TAA" /></Field>
            <Field label="Số hoá đơn *"><Input value={inv.number} onChange={(e) => setInv({ ...inv, number: e.target.value })} /></Field>
            <Field label="Ngày lập"><Input type="date" value={inv.date} onChange={(e) => setInv({ ...inv, date: e.target.value })} /></Field>
            <Field label="Hình thức thanh toán">
              <Select value={inv.paymentMethod} onChange={(e) => setInv({ ...inv, paymentMethod: e.target.value as Invoice['paymentMethod'] })}>
                <option value="TM/CK">TM/CK</option><option value="CK">Chuyển khoản</option><option value="TM">Tiền mặt</option>
              </Select>
            </Field>
            <Field label="Trạng thái">
              <Select value={inv.status} onChange={(e) => setInv({ ...inv, status: e.target.value as InvoiceStatus })}>
                {Object.entries(INVOICE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>
            </Field>
            <Field label={direction === 'in' ? 'Chọn nhà cung cấp' : 'Chọn khách hàng'} className="col-span-2">
              <Select value={inv.partnerId ?? ''} onChange={(e) => pickPartner(e.target.value)}>
                <option value="">— Nhập tay —</option>
                {kindPartners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
            <Field label={direction === 'in' ? 'Tên người bán *' : 'Tên đơn vị mua *'} className="col-span-2 md:col-span-4"><Input value={inv.partnerName} onChange={(e) => setInv({ ...inv, partnerName: e.target.value })} /></Field>
            <Field label="Mã số thuế" className="col-span-2"><Input value={inv.partnerTaxCode} onChange={(e) => setInv({ ...inv, partnerTaxCode: e.target.value })} /></Field>
            <Field label="Địa chỉ" className="col-span-2 md:col-span-4"><Input value={inv.partnerAddress} onChange={(e) => setInv({ ...inv, partnerAddress: e.target.value })} /></Field>
            {inv.kind !== 'original' && <Field label={inv.kind === 'adjustment' ? 'Điều chỉnh cho hoá đơn' : 'Thay thế cho hoá đơn'} className="col-span-2 md:col-span-3"><Input value={inv.relatedNo ?? ''} onChange={(e) => setInv({ ...inv, relatedNo: e.target.value })} /></Field>}
            {inv.lookupCode && <Field label="Mã của CQT" className="col-span-2 md:col-span-3"><Input value={inv.lookupCode} readOnly /></Field>}
            <Field label="Ghi chú" className="col-span-2 md:col-span-6"><Input value={inv.note} onChange={(e) => setInv({ ...inv, note: e.target.value })} /></Field>
            {direction === 'in' && (
              <label className="col-span-2 flex items-center gap-2 text-sm md:col-span-6">
                <input type="checkbox" className="h-4 w-4 rounded accent-brand-600" checked={inv.deductible} onChange={(e) => setInv({ ...inv, deductible: e.target.checked })} />
                Thuế GTGT đầu vào <b>được khấu trừ</b> (bỏ chọn nếu hàng hoá dùng cho hoạt động không chịu thuế, chi phí không hợp lệ...)
              </label>
            )}
          </div>
        </Card>
        <Card title="Hàng hoá, dịch vụ">
          {isXml ? (
            <>
              <LineEditor lines={inv.lines} onChange={() => {}} readOnly />
              <div className="mt-4 rounded-xl border border-brand-200 bg-brand-50/50 p-4 text-sm">
                <div className="mb-2 font-semibold text-brand-800">Tổng hợp theo thuế suất trên hoá đơn điện tử gốc (dùng để kê khai)</div>
                <table className="tbl"><thead><tr><th>Thuế suất</th><th className="text-right">Thành tiền chưa thuế</th><th className="text-right">Tiền thuế</th></tr></thead>
                  <tbody>{inv.summary.map((s) => <tr key={s.rate}><td>{rateLabel(s.rate)}</td><td className="text-right num">{fmt(s.base)}</td><td className="text-right num">{fmt(s.vat)}</td></tr>)}</tbody>
                  <tfoot><tr><td className="font-semibold">Tổng thanh toán</td><td className="text-right num font-semibold">{fmt(inv.totalBase)}</td><td className="text-right num font-semibold">{fmt(inv.totalVat)}</td></tr>
                    <tr><td colSpan={3} className="text-right text-base font-bold text-brand-700">{fmt(inv.total)} ₫ <span className="block text-xs font-normal italic text-slate-500">{moneyToWords(inv.total)}</span></td></tr></tfoot>
                </table>
              </div>
            </>
          ) : <LineEditor lines={inv.lines} onChange={(lines) => setInv({ ...inv, lines })} priceField={direction === 'in' ? 'costPrice' : 'salePrice'} />}
        </Card>
      </div>
      {confirm.node}
    </div>
  );
}
