import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Landmark, Printer, Download, AlertTriangle, CalendarClock, Info } from 'lucide-react';
import { useStore } from '../lib/store';
import { computeDeclaration, countsForTax, Declaration } from '../lib/tax';
import { makePeriod, inPeriod, today, dueDate, fmtDate } from '../lib/period';
import { fmt } from '../lib/money';
import { rateLabel } from '../lib/calc';
import { downloadCsv } from '../lib/csv';
import { Button, Card, NumberInput, PageHeader, Select, Stat, Tabs, cx } from '../components/ui';
import type { Invoice, VatRate } from '../lib/types';

export const DECL_ROWS = (d: Declaration): { code?: string; label: string; v?: string; t?: string; vv?: number; tv?: number; bold?: boolean; section?: boolean; input?: 'c22' | 'c37' | 'c38' | 'c39a' | 'c40b' | 'c42' }[] => [
  { code: '21', label: 'Không phát sinh hoạt động mua, bán trong kỳ', t: '21', tv: undefined },
  { code: '22', label: 'Thuế giá trị gia tăng còn được khấu trừ kỳ trước chuyển sang', t: '22', tv: d.c22, input: 'c22' },
  { section: true, label: 'II. Kê khai thuế giá trị gia tăng phải nộp ngân sách nhà nước' },
  { section: true, label: '1. Hàng hoá, dịch vụ mua vào trong kỳ' },
  { label: 'a) Giá trị và thuế giá trị gia tăng của hàng hoá, dịch vụ mua vào', v: '23', vv: d.c23, t: '24', tv: d.c24 },
  { label: 'b) Tổng số thuế giá trị gia tăng được khấu trừ kỳ này', t: '25', tv: d.c25, bold: true },
  { section: true, label: '2. Hàng hoá, dịch vụ bán ra trong kỳ' },
  { label: '2.1. Hàng hoá, dịch vụ bán ra không chịu thuế giá trị gia tăng', v: '26', vv: d.c26 },
  { label: '2.2. Hàng hoá, dịch vụ bán ra chịu thuế giá trị gia tăng ([27]=[29]+[30]+[32]+[32a]; [28]=[31]+[33])', v: '27', vv: d.c27, t: '28', tv: d.c28 },
  { label: 'a) Hàng hoá, dịch vụ bán ra chịu thuế suất 0%', v: '29', vv: d.c29 },
  { label: 'b) Hàng hoá, dịch vụ bán ra chịu thuế suất 5%', v: '30', vv: d.c30, t: '31', tv: d.c31 },
  { label: 'c) Hàng hoá, dịch vụ bán ra chịu thuế suất 10% (gồm cả HHDV được giảm thuế còn 8%)', v: '32', vv: d.c32, t: '33', tv: d.c33 },
  { label: 'd) Hàng hoá, dịch vụ bán ra không phải kê khai, tính nộp thuế giá trị gia tăng', v: '32a', vv: d.c32a },
  { label: '3. Tổng doanh thu và thuế GTGT của HHDV bán ra ([34]=[26]+[27]; [35]=[28])', v: '34', vv: d.c34, t: '35', tv: d.c35, bold: true },
  { label: 'III. Thuế giá trị gia tăng phát sinh trong kỳ ([36]=[35]-[25])', t: '36', tv: d.c36, bold: true },
  { section: true, label: 'IV. Điều chỉnh tăng, giảm thuế giá trị gia tăng còn được khấu trừ của các kỳ trước' },
  { label: '1. Điều chỉnh giảm', t: '37', tv: d.c37, input: 'c37' },
  { label: '2. Điều chỉnh tăng', t: '38', tv: d.c38, input: 'c38' },
  { label: 'V. Thuế GTGT nhận bàn giao được khấu trừ trong kỳ', t: '39a', tv: d.c39a, input: 'c39a' },
  { section: true, label: 'VI. Xác định nghĩa vụ thuế giá trị gia tăng phải nộp trong kỳ' },
  { label: '1. Thuế GTGT phải nộp của hoạt động sản xuất kinh doanh trong kỳ ([40a]=[36]-[22]+[37]-[38]-[39a] ≥ 0)', t: '40a', tv: d.c40a },
  { label: '2. Thuế GTGT mua vào của dự án đầu tư được bù trừ với thuế GTGT phải nộp của hoạt động SXKD cùng kỳ tính thuế', t: '40b', tv: d.c40b, input: 'c40b' },
  { label: '3. Thuế GTGT còn phải nộp trong kỳ ([40]=[40a]-[40b])', t: '40', tv: d.c40, bold: true },
  { label: '4. Thuế GTGT chưa khấu trừ hết kỳ này ([41]=[36]-[22]+[37]-[38]-[39a] < 0)', t: '41', tv: d.c41 },
  { label: '4.1. Thuế GTGT đề nghị hoàn', t: '42', tv: d.c42, input: 'c42' },
  { label: '4.2. Thuế GTGT còn được khấu trừ chuyển kỳ sau ([43]=[41]-[42])', t: '43', tv: d.c43, bold: true },
];

export function useDeclaration(key: string) {
  const { invoices, settings, taxInputs } = useStore();
  return useMemo(() => {
    const [y, r] = key.split('-');
    const p = makePeriod(r.startsWith('Q') ? 'quarter' : 'month', Number(y), Number(r.slice(1)));
    return computeDeclaration(invoices, p, settings, taxInputs);
  }, [invoices, settings, taxInputs, key]);
}

export default function TaxReport() {
  const { invoices, settings, taxInputs, setTaxInput, setSettings } = useStore();
  const nav = useNavigate();
  const t = today();
  const type = settings.periodType;
  const [year, setYear] = useState(Number(t.slice(0, 4)));
  const [idx, setIdx] = useState(type === 'quarter' ? Math.floor((Number(t.slice(5, 7)) - 1) / 3) + 1 : Number(t.slice(5, 7)));
  const [tab, setTab] = useState<'tk' | 'out' | 'in' | 'pl'>('tk');
  const period = makePeriod(type, year, Math.min(idx, type === 'quarter' ? 4 : 12));
  const d = useDeclaration(period.key);
  const inp = taxInputs[period.key] ?? { c37: 0, c38: 0, c39a: 0, c40b: 0, c42: 0 };
  const setInp = (k: string, v: number | undefined) => setTaxInput(period.key, { ...inp, [k]: v });
  const rows = DECL_ROWS(d);
  const due = dueDate(period);

  const exportDecl = () => downloadCsv(`to-khai-01GTGT-${period.key}.csv`, [
    ['TỜ KHAI THUẾ GIÁ TRỊ GIA TĂNG (Mẫu số 01/GTGT - Thông tư 80/2021/TT-BTC)'], [`Kỳ tính thuế: ${period.label}`], [`Người nộp thuế: ${settings.company.name}`], [`Mã số thuế: ${settings.company.taxCode}`], [],
    ['Chỉ tiêu', 'Mã giá trị', 'Giá trị HHDV', 'Mã thuế', 'Thuế GTGT'],
    ...rows.map((r) => [r.label, r.v ? `[${r.v}]` : '', r.vv ?? '', r.t ? `[${r.t}]` : '', r.code === '21' ? (d.c21 ? 'X' : '') : r.tv ?? '']),
  ]);

  return (
    <div>
      <PageHeader title="Báo cáo thuế GTGT" subtitle="Tự động lập tờ khai 01/GTGT (phương pháp khấu trừ) từ hoá đơn đầu vào, đầu ra" icon={<Landmark size={20} />}
        actions={<>
          <Select value={type} onChange={(e) => { setSettings({ periodType: e.target.value as 'quarter' | 'month' }); setIdx(1); }} className="w-auto min-w-[11rem]">
            <option value="quarter">Khai theo quý</option><option value="month">Khai theo tháng</option>
          </Select>
          <Select value={idx} onChange={(e) => setIdx(Number(e.target.value))} className="w-auto min-w-[8rem]">
            {Array.from({ length: type === 'quarter' ? 4 : 12 }, (_, i) => <option key={i} value={i + 1}>{type === 'quarter' ? 'Quý' : 'Tháng'} {i + 1}</option>)}
          </Select>
          <Select value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-auto min-w-[7rem]">{Array.from({ length: 6 }, (_, i) => Number(t.slice(0, 4)) - 4 + i).map((y) => <option key={y}>{y}</option>)}</Select>
          <Button icon={<Download size={16} />} onClick={exportDecl}>Xuất Excel</Button>
          <Button variant="primary" icon={<Printer size={16} />} onClick={() => nav('/in/to-khai/' + period.key)}>In tờ khai</Button>
        </>} />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Thuế GTGT đầu ra [35]" value={fmt(d.c35) + ' ₫'} sub={`${d.outCount} hoá đơn bán ra`} tone="amber" />
        <Stat label="Thuế đầu vào được khấu trừ [25]" value={fmt(d.c25) + ' ₫'} sub={`${d.inCount} hoá đơn mua vào · kỳ trước chuyển sang ${fmt(d.c22)}`} tone="green" />
        {d.c40 > 0 ? <Stat label="Thuế GTGT phải nộp [40]" value={fmt(d.c40) + ' ₫'} tone="red" sub="Nộp cùng hạn nộp tờ khai" />
          : <Stat label="Chuyển khấu trừ kỳ sau [43]" value={fmt(d.c43) + ' ₫'} tone="blue" sub="Không phát sinh số phải nộp" />}
        <Stat label="Hạn nộp tờ khai" value={fmtDate(due)} icon={<CalendarClock size={18} />} tone={due < t ? 'red' : 'violet'} sub={due < t ? 'Đã quá hạn (nếu chưa nộp)' : 'Ngày cuối cùng nộp tờ khai & tiền thuế'} />
      </div>

      {d.warnings.length > 0 && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <div className="mb-1 flex items-center gap-2 font-semibold"><AlertTriangle size={16} />Cần kiểm tra trước khi nộp</div>
          <ul className="list-disc pl-6">{d.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </div>
      )}

      <div className="mb-3"><Tabs value={tab} onChange={setTab} items={[{ value: 'tk', label: 'Tờ khai 01/GTGT' }, { value: 'out', label: 'Bảng kê bán ra' }, { value: 'in', label: 'Bảng kê mua vào' }, { value: 'pl', label: 'Phụ lục giảm thuế 8%' }]} /></div>

      {tab === 'tk' && (
        <Card pad={false} title={<span>Tờ khai thuế GTGT – {period.label} <span className="ml-2 text-xs font-normal text-slate-500">({fmtDate(period.from)} – {fmtDate(period.to)})</span></span>}>
          <div className="overflow-x-auto">
            <table className="tbl min-w-[760px]">
              <thead><tr><th>Chỉ tiêu</th><th className="w-16 text-center">Mã</th><th className="w-44 text-right">Giá trị HHDV (chưa thuế)</th><th className="w-16 text-center">Mã</th><th className="w-44 text-right">Thuế GTGT</th></tr></thead>
              <tbody>
                {rows.map((r, i) => r.section ? (
                  <tr key={i}><td colSpan={5} className="bg-slate-50/70 font-semibold text-slate-700">{r.label}</td></tr>
                ) : (
                  <tr key={i} className={cx(r.bold && 'font-semibold')}>
                    <td className="text-slate-700">{r.label}</td>
                    <td className="text-center font-mono text-xs text-slate-400">{r.v && `[${r.v}]`}</td>
                    <td className="text-right num">{r.vv !== undefined ? fmt(r.vv) : ''}</td>
                    <td className="text-center font-mono text-xs text-slate-400">{r.t && `[${r.t}]`}</td>
                    <td className="text-right num">
                      {r.code === '21' ? (d.c21 ? '☒' : '☐') : r.input ? (
                        <div className="flex items-center justify-end gap-1">
                          <NumberInput cell value={r.tv ?? 0} onChange={(n) => setInp(r.input!, n)} className="w-36 border-slate-200 bg-amber-50/50" />
                        </div>
                      ) : r.tv !== undefined ? <span className={r.code === undefined && r.t === '40' && (r.tv ?? 0) > 0 ? 'text-rose-600' : ''}>{fmt(r.tv)}</span> : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-start gap-2 border-t border-slate-100 p-4 text-xs text-slate-500">
            <Info size={14} className="mt-0.5 shrink-0" />
            <div className="space-y-1">
              <p>Ô nền vàng là chỉ tiêu nhập tay. Chỉ tiêu [22] tự động lấy từ [43] của kỳ trước {typeof inp.c22 === 'number' && <button className="text-brand-600 underline" onClick={() => setInp('c22', undefined)}>(khôi phục tự động)</button>}; kỳ đầu tiên lấy theo số dư trong Cài đặt.</p>
              <p>Hoá đơn đã huỷ và hoá đơn gốc bị thay thế không được tính. Hoá đơn điều chỉnh được kê khai vào kỳ lập hoá đơn điều chỉnh (Nghị định 123/2020, sửa đổi bởi Nghị định 70/2025).</p>
              <p>Tờ khai dùng để đối chiếu, kiểm tra trước khi kê khai chính thức trên eTax/HTKK.</p>
            </div>
          </div>
        </Card>
      )}
      {(tab === 'out' || tab === 'in') && <Listing invoices={invoices.filter((i) => i.direction === tab && inPeriod(i.date, period))} dir={tab} periodKey={period.key} />}
      {tab === 'pl' && (
        <Card title="Phụ lục: Giảm thuế GTGT theo Nghị quyết 204/2025/QH15">
          <table className="tbl">
            <thead><tr><th>Chỉ tiêu</th><th className="text-right">Giá trị HHDV chưa thuế</th><th className="text-right">Thuế suất theo quy định</th><th className="text-right">Thuế suất sau giảm</th><th className="text-right">Thuế GTGT được giảm</th></tr></thead>
            <tbody><tr><td>Hàng hoá, dịch vụ bán ra được giảm thuế trong kỳ</td><td className="text-right num">{fmt(d.reduced8Base)}</td><td className="text-right">10%</td><td className="text-right">8%</td><td className="text-right num font-semibold">{fmt(d.reduced8Amount)}</td></tr></tbody>
          </table>
          <p className="mt-3 text-xs text-slate-500">Thuế GTGT được giảm = Giá trị HHDV chưa thuế × 10% × 20%. Tổng thuế 8% đã xuất trên hoá đơn: {fmt(d.reduced8Vat)} ₫.</p>
        </Card>
      )}
    </div>
  );
}

function Listing({ invoices, dir, periodKey }: { invoices: Invoice[]; dir: 'in' | 'out'; periodKey: string }) {
  const groups: { rate: VatRate; rows: { inv: Invoice; base: number; vat: number }[] }[] = [];
  const order: VatRate[] = ['KCT', 'KKKNT', '0', '5', '8', '10'];
  for (const r of order) {
    const rows = invoices.filter(countsForTax).flatMap((inv) => inv.summary.filter((s) => s.rate === r).map((s) => ({ inv, base: s.base, vat: s.vat })));
    if (rows.length) groups.push({ rate: r, rows: rows.sort((a, b) => a.inv.date.localeCompare(b.inv.date)) });
  }
  const tb = groups.reduce((a, g) => a + g.rows.reduce((b, r) => b + r.base, 0), 0);
  const tv = groups.reduce((a, g) => a + g.rows.reduce((b, r) => b + r.vat, 0), 0);
  const csv = () => {
    const rows: (string | number)[][] = [['STT', 'Ký hiệu', 'Số HĐ', 'Ngày lập', dir === 'out' ? 'Người mua' : 'Người bán', 'MST', 'Thuế suất', 'Giá trị chưa thuế', 'Thuế GTGT']];
    let n = 0;
    groups.forEach((g) => { rows.push([`Thuế suất ${rateLabel(g.rate)}`]); g.rows.forEach((r) => rows.push([++n, r.inv.form + r.inv.series, r.inv.number, fmtDate(r.inv.date), r.inv.partnerName, r.inv.partnerTaxCode, rateLabel(g.rate), r.base, r.vat])); });
    rows.push(['', '', '', '', 'TỔNG CỘNG', '', '', tb, tv]);
    downloadCsv(`bang-ke-${dir === 'out' ? 'ban-ra' : 'mua-vao'}-${periodKey}.csv`, rows);
  };
  return (
    <Card pad={false} title={`Bảng kê hoá đơn ${dir === 'out' ? 'bán ra' : 'mua vào'}`} actions={<Button size="sm" icon={<Download size={14} />} onClick={csv}>Xuất Excel</Button>}>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>STT</th><th>Ký hiệu</th><th>Số HĐ</th><th>Ngày</th><th>{dir === 'out' ? 'Người mua' : 'Người bán'}</th><th>MST</th><th className="text-right">Chưa thuế</th><th className="text-right">Thuế GTGT</th></tr></thead>
          <tbody>
            {groups.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-slate-400">Không có hoá đơn trong kỳ</td></tr>}
            {groups.map((g) => {
              const gb = g.rows.reduce((a, r) => a + r.base, 0), gv = g.rows.reduce((a, r) => a + r.vat, 0);
              return [
                <tr key={g.rate + 'h'}><td colSpan={8} className="bg-slate-50 font-semibold">Thuế suất {rateLabel(g.rate)}</td></tr>,
                ...g.rows.map((r, i) => (
                  <tr key={g.rate + i}><td className="text-slate-400">{i + 1}</td><td className="font-mono text-xs">{r.inv.form}{r.inv.series}</td><td>{r.inv.number}</td><td>{fmtDate(r.inv.date)}</td><td className="max-w-xs truncate">{r.inv.partnerName}</td><td className="font-mono text-xs">{r.inv.partnerTaxCode}</td><td className="text-right num">{fmt(r.base)}</td><td className="text-right num">{fmt(r.vat)}</td></tr>
                )),
                <tr key={g.rate + 't'} className="font-semibold"><td colSpan={6} className="text-right">Cộng {rateLabel(g.rate)}</td><td className="text-right num">{fmt(gb)}</td><td className="text-right num">{fmt(gv)}</td></tr>,
              ];
            })}
          </tbody>
          <tfoot><tr className="font-bold"><td colSpan={6} className="text-right">TỔNG CỘNG</td><td className="text-right num">{fmt(tb)}</td><td className="text-right num">{fmt(tv)}</td></tr></tfoot>
        </table>
      </div>
    </Card>
  );
}
