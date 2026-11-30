import { useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FileInput, FileOutput, Plus, Upload, Download, FileCode2, PackagePlus } from 'lucide-react';
import { useStore, SERVER_MODE } from '../lib/store';
import { uploadFile } from '../lib/api';
import { fmt } from '../lib/money';
import { fmtDate, makePeriod, inPeriod, today } from '../lib/period';
import { INVOICE_STATUS } from '../lib/labels';
import { rateLabel } from '../lib/calc';
import { parseInvoiceXml } from '../lib/xml';
import { expandInvoiceFiles } from '../lib/zip';
import { downloadCsv } from '../lib/csv';
import { countsForTax } from '../lib/tax';
import { planInvoiceStock } from '../lib/stock';
import { Badge, Button, Card, Empty, PageHeader, SearchInput, Select, Stat, matches, toast } from '../components/ui';
import type { Invoice } from '../lib/types';

export default function Invoices() {
  const { dir } = useParams();
  const direction: 'in' | 'out' = dir === 'mua-vao' ? 'in' : 'out';
  const { invoices, settings, upsert, partners, vouchers, products } = useStore();
  const nav = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const t = today();
  const [year, setYear] = useState(Number(t.slice(0, 4)));
  const [per, setPer] = useState<string>('Q' + (Math.floor((Number(t.slice(5, 7)) - 1) / 3) + 1));
  const [q, setQ] = useState('');
  const period = per === 'ALL' ? null : per.startsWith('Q') ? makePeriod('quarter', year, Number(per.slice(1))) : makePeriod('month', year, Number(per.slice(1)));
  const list = useMemo(() => invoices.filter((i) => i.direction === direction && (!period || inPeriod(i.date, period)) && matches(q, i.number, i.partnerName, i.partnerTaxCode, i.series)).sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number)), [invoices, direction, period?.key, q]); // eslint-disable-line
  const valid = list.filter(countsForTax);
  const sumBase = valid.reduce((a, i) => a + i.totalBase, 0);
  const sumVat = valid.reduce((a, i) => a + i.totalVat, 0);
  const isOut = direction === 'out';
  const label = isOut ? 'bán ra' : 'mua vào';

  const importXml = async (files: FileList | null) => {
    if (!files?.length) return;
    let ok = 0; let dupCount = 0;
    const expanded = await expandInvoiceFiles(Array.from(files));
    const errs: string[] = [...expanded.errors];
    for (const f of expanded.files) {
      try {
        const text = await f.text();
        const { invoice } = parseInvoiceXml(text, settings.company.taxCode);
        const dup = useStore.getState().invoices.find((x) => x.direction === invoice.direction && x.series === invoice.series && x.number === invoice.number && x.partnerTaxCode === invoice.partnerTaxCode && x.form === invoice.form);
        if (dup) { dupCount++; errs.push(`${f.name}: hoá đơn ${invoice.series}-${invoice.number} đã có, bỏ qua bản trùng`); continue; }
        // đọc danh sách mới nhất: các file trước trong cùng lượt nhập có thể vừa tạo đối tác này
        const p = useStore.getState().partners.find((x) => x.taxCode && x.taxCode === invoice.partnerTaxCode);
        if (p) invoice.partnerId = p.id;
        else if (invoice.partnerTaxCode) {
          const np = { id: crypto.randomUUID?.() ?? String(Date.now() + ok), type: invoice.direction === 'in' ? 'supplier' as const : 'customer' as const, code: (invoice.direction === 'in' ? 'NCC' : 'KH') + String(useStore.getState().partners.length + 1).padStart(3, '0'), name: invoice.partnerName, taxCode: invoice.partnerTaxCode, address: invoice.partnerAddress, phone: '', email: '', contact: '' };
          upsert('partners', np); invoice.partnerId = np.id;
        }
        if (invoice.direction === 'in' && invoice.total >= 5_000_000 && invoice.paymentMethod === 'TM') invoice.deductible = false;
        if (SERVER_MODE) {
          try { invoice.fileKey = await uploadFile(f); }
          catch (e) { errs.push(`${f.name}: đã nhập nhưng chưa lưu được file gốc (${(e as Error).message})`); }
        }
        upsert('invoices', invoice); ok++;
        if (invoice.direction !== direction) errs.push(`${f.name}: là hoá đơn ${invoice.direction === 'out' ? 'bán ra' : 'mua vào'}, đã lưu vào danh sách tương ứng`);
      } catch (e) { errs.push(`${f.name}: ${(e as Error).message}`); }
    }
    if (ok) toast.success(`Đã nhập ${ok} hoá đơn` + (dupCount ? `, bỏ qua ${dupCount} bản trùng` : ''));
    errs.forEach((e) => toast.error(e));
    if (fileRef.current) fileRef.current.value = '';
  };

  // Hoá đơn mua vào có hàng hoá nhưng chưa lập phiếu kho
  const needStock = isOut ? [] : list.filter((i) => countsForTax(i) && !vouchers.some((v) => v.invoiceId === i.id) && (() => { const p = planInvoiceStock(i, products); return p.inLines.length + p.outLines.length > 0; })());
  const stockAll = () => {
    const made: string[] = [];
    // nhập theo ngày tăng dần để phiếu xuất trả nằm sau phiếu nhập
    [...needStock].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt).forEach((i) => {
      const vid = useStore.getState().invoiceToStockIn(i.id);
      const v = vid && useStore.getState().vouchers.filter((x) => x.invoiceId === i.id);
      if (v) made.push(...v.map((x) => x.no));
    });
    toast.success(`Đã lập ${made.length} phiếu kho: ${made.join(', ')}`);
  };

  const exportCsv = () => {
    const rows: (string | number)[][] = [
      [`BẢNG KÊ HOÁ ĐƠN, CHỨNG TỪ HÀNG HOÁ, DỊCH VỤ ${label.toUpperCase()}`], [`Kỳ: ${period?.label ?? 'Tất cả'}`], [`Người nộp thuế: ${settings.company.name} - MST: ${settings.company.taxCode}`], [],
      ['STT', 'Ký hiệu mẫu', 'Ký hiệu HĐ', 'Số HĐ', 'Ngày lập', isOut ? 'Tên người mua' : 'Tên người bán', 'MST', 'Thuế suất', 'Doanh số chưa thuế', 'Thuế GTGT', 'Trạng thái', 'Ghi chú'],
    ];
    let n = 0;
    list.forEach((i) => i.summary.forEach((s) => rows.push([++n, i.form, i.series, i.number, fmtDate(i.date), i.partnerName, i.partnerTaxCode, rateLabel(s.rate), countsForTax(i) ? s.base : 0, countsForTax(i) ? s.vat : 0, INVOICE_STATUS[i.status].label, i.kind !== 'original' ? (i.kind === 'adjustment' ? 'HĐ điều chỉnh ' : 'HĐ thay thế ') + (i.relatedNo ?? '') : ''])));
    rows.push(['', '', '', '', '', 'TỔNG CỘNG', '', '', sumBase, sumVat]);
    downloadCsv(`bang-ke-${isOut ? 'ban-ra' : 'mua-vao'}-${period?.key ?? 'tat-ca'}.csv`, rows);
  };

  return (
    <div>
      <PageHeader title={`Hoá đơn ${label}`} subtitle={isOut ? 'Quản lý hoá đơn GTGT đầu ra theo Nghị định 123/2020, Thông tư 78/2021' : 'Quản lý hoá đơn đầu vào, kiểm soát điều kiện khấu trừ thuế'} icon={isOut ? <FileOutput size={20} /> : <FileInput size={20} />}
        actions={<>
          <input ref={fileRef} type="file" accept=".xml,.zip,text/xml,application/zip" multiple hidden onChange={(e) => importXml(e.target.files)} />
          <Button icon={<Upload size={16} />} onClick={() => fileRef.current?.click()}>Nhập XML / ZIP hoá đơn</Button>
          {needStock.length > 0 && <Button icon={<PackagePlus size={16} />} onClick={stockAll}>Nhập kho {needStock.length} HĐ chưa nhập</Button>}
          <Button icon={<Download size={16} />} onClick={exportCsv}>Xuất bảng kê Excel</Button>
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => nav(`/hoa-don/${dir}/moi`)}>Thêm hoá đơn</Button>
        </>} />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Số hoá đơn" value={list.length} sub={`${valid.length} hợp lệ đưa vào kê khai`} icon={<FileCode2 size={18} />} tone="violet" />
        <Stat label={isOut ? 'Doanh thu chưa thuế' : 'Giá trị mua chưa thuế'} value={fmt(sumBase) + ' ₫'} tone="blue" />
        <Stat label={isOut ? 'Thuế GTGT đầu ra' : 'Thuế GTGT đầu vào'} value={fmt(sumVat) + ' ₫'} tone={isOut ? 'amber' : 'green'} />
      </div>
      <Card pad={false} title={<div className="flex flex-wrap items-center gap-2">
        <Select value={per} onChange={(e) => setPer(e.target.value)} className="w-auto min-w-[9rem]">
          <option value="ALL">Tất cả</option>
          {[1, 2, 3, 4].map((i) => <option key={i} value={'Q' + i}>Quý {i}</option>)}
          {Array.from({ length: 12 }, (_, i) => <option key={i} value={'M' + (i + 1)}>Tháng {i + 1}</option>)}
        </Select>
        {per !== 'ALL' && <Select value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-auto min-w-[7rem]">{Array.from({ length: 6 }, (_, i) => Number(t.slice(0, 4)) - 4 + i).map((y) => <option key={y}>{y}</option>)}</Select>}
        <SearchInput value={q} onChange={setQ} placeholder="Số HĐ, tên, MST..." /></div>}>
        {list.length === 0 ? <Empty icon={<FileCode2 />} title={`Chưa có hoá đơn ${label} trong kỳ`} text="Bạn có thể nhập nhanh hàng loạt file XML hoặc ZIP tải về từ hoadondientu.gdt.gov.vn hoặc nhà cung cấp hoá đơn." /> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Ký hiệu</th><th>Số HĐ</th><th>Ngày</th><th>{isOut ? 'Người mua' : 'Người bán'}</th><th>MST</th><th>Thuế suất</th><th className="text-right">Chưa thuế</th><th className="text-right">Thuế GTGT</th><th className="text-right">Tổng tiền</th><th>Trạng thái</th></tr></thead>
              <tbody>
                {list.map((i: Invoice) => (
                  <tr key={i.id} className={'cursor-pointer ' + (!countsForTax(i) ? 'opacity-60' : '')} onClick={() => nav(`/hoa-don/${dir}/${i.id}`)}>
                    <td className="font-mono text-xs">{i.form}{i.series}</td>
                    <td className="font-medium text-brand-700">{i.number}</td>
                    <td>{fmtDate(i.date)}</td>
                    <td className="max-w-xs truncate">{i.partnerName}</td>
                    <td className="font-mono text-xs">{i.partnerTaxCode}</td>
                    <td className="whitespace-nowrap">{i.summary.map((s) => rateLabel(s.rate)).join(', ')}</td>
                    <td className="text-right num">{fmt(i.totalBase)}</td>
                    <td className="text-right num">{fmt(i.totalVat)}</td>
                    <td className="text-right num font-medium">{fmt(i.total)}</td>
                    <td className="whitespace-nowrap">
                      <Badge color={INVOICE_STATUS[i.status].color}>{INVOICE_STATUS[i.status].label}</Badge>{' '}
                      {i.kind !== 'original' && <Badge color="violet">{i.kind === 'adjustment' ? 'Điều chỉnh' : 'Thay thế'}</Badge>}{' '}
                      {i.source === 'xml' && <Badge color="blue">XML</Badge>}{' '}
                      {!isOut && !i.deductible && <Badge color="red">Không khấu trừ</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
