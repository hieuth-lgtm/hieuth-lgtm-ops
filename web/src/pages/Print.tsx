import { ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { useStore } from '../lib/store';
import { summarize, rateLabel } from '../lib/calc';
import { fmt, fmtQty, moneyToWords } from '../lib/money';
import { computeStock } from '../lib/stock';
import { fmtDate } from '../lib/period';
import { Button } from '../components/ui';
import { DECL_ROWS, useDeclaration } from './TaxReport';
import type { Company } from '../lib/types';

const dateLong = (s: string) => { const [y, m, d] = s.split('-'); return `Ngày ${d} tháng ${m} năm ${y}`; };

function Shell({ children, title }: { children: ReactNode; title: string }) {
  const nav = useNavigate();
  return (
    <div className="min-h-full bg-slate-100 py-6 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between px-2">
        <Button icon={<ArrowLeft size={16} />} onClick={() => nav(-1)}>Quay lại</Button>
        <div className="text-sm text-slate-500">{title}</div>
        <Button variant="primary" icon={<Printer size={16} />} onClick={() => window.print()}>In / Lưu PDF</Button>
      </div>
      <div className="print-area doc mx-auto max-w-[210mm] bg-white p-[14mm] shadow-xl">{children}</div>
    </div>
  );
}

const Sign = ({ roles }: { roles: { t: string; n?: string }[] }) => (
  <div className="mt-6 grid text-center" style={{ gridTemplateColumns: `repeat(${roles.length}, 1fr)` }}>
    {roles.map((r) => (
      <div key={r.t}><div className="font-bold">{r.t}</div><div className="italic text-[12px]">(Ký, họ tên)</div><div className="mt-16 font-bold">{r.n}</div></div>
    ))}
  </div>
);

const CompanyHead = ({ c }: { c: Company }) => (
  <div className="flex items-center gap-3">
    <img src="/logo-mark.png" alt="" className="h-16 w-16 object-contain" />
    <div>
      <div className="font-bold uppercase">{c.name}</div>
      <div>Địa chỉ: {c.address}</div>
      <div>MST: {c.taxCode}{c.phone && ` · ĐT: ${c.phone}`}</div>
    </div>
  </div>
);

export default function PrintPage() {
  const { type, id } = useParams();
  if (type === 'to-khai') return <Declaration periodKey={id!} />;
  if (type === 'bao-gia') return <QuotePrint id={id!} />;
  if (type === 'phieu-xuat' || type === 'phieu-nhap') return <VoucherPrint id={id!} />;
  if (type === 'hoa-don') return <InvoicePrint id={id!} />;
  return <div className="p-8">Không tìm thấy mẫu in</div>;
}

function QuotePrint({ id }: { id: string }) {
  const { quotes, partners, settings } = useStore();
  const q = quotes.find((x) => x.id === id);
  if (!q) return <div className="p-8">Không tìm thấy báo giá</div>;
  const c = settings.company;
  const cust = partners.find((p) => p.id === q.customerId);
  const t = summarize(q.lines);
  const hasDisc = q.lines.some((l) => l.discountPct);
  return (
    <Shell title={`Báo giá ${q.no}`}>
      <div className="flex items-start justify-between gap-6 border-b-2 border-black pb-3">
        <CompanyHead c={c} />
        <div className="shrink-0 whitespace-nowrap text-right text-[12px]">{c.email && <div>Email: {c.email}</div>}{c.bankAccount && <div>STK: {c.bankAccount}</div>}{c.bankName && <div>{c.bankName}</div>}</div>
      </div>
      <h1 className="mt-5 text-center text-2xl font-bold">BẢNG BÁO GIÁ</h1>
      <div className="text-center italic">Số: {q.no} · {dateLong(q.date)}</div>
      <div className="mt-4 grid gap-0.5">
        <div><b>Kính gửi:</b> {cust?.name}</div>
        {cust?.address && <div><b>Địa chỉ:</b> {cust.address}</div>}
        {(cust?.contact || cust?.phone) && <div><b>Người liên hệ:</b> {cust?.contact} {cust?.phone && `· ${cust.phone}`}</div>}
        <div className="mt-2">{c.name} trân trọng gửi tới Quý khách bảng báo giá như sau:</div>
      </div>
      <table className="tbl-doc mt-3">
        <thead><tr><th>STT</th><th>Tên hàng hoá, dịch vụ</th><th>ĐVT</th><th>SL</th><th>Đơn giá</th>{hasDisc && <th>CK</th>}<th>Thành tiền</th><th>VAT</th></tr></thead>
        <tbody>
          {q.lines.map((l, i) => (
            <tr key={l.id}><td className="text-center">{i + 1}</td><td>{l.name}</td><td className="text-center">{l.unit}</td><td className="text-right">{fmtQty(l.qty)}</td><td className="text-right">{fmt(l.price)}</td>{hasDisc && <td className="text-right">{l.discountPct ? l.discountPct + '%' : ''}</td>}<td className="text-right">{fmt(l.amount)}</td><td className="text-center">{rateLabel(l.vatRate)}</td></tr>
          ))}
          <tr><td colSpan={hasDisc ? 6 : 5} className="text-right font-bold">Cộng tiền hàng</td><td className="text-right font-bold">{fmt(t.base)}</td><td /></tr>
          <tr><td colSpan={hasDisc ? 6 : 5} className="text-right">Thuế GTGT</td><td className="text-right">{fmt(t.vat)}</td><td /></tr>
          <tr><td colSpan={hasDisc ? 6 : 5} className="text-right font-bold">TỔNG CỘNG</td><td className="text-right font-bold">{fmt(t.total)}</td><td /></tr>
        </tbody>
      </table>
      <div className="mt-2 italic">Bằng chữ: {moneyToWords(t.total)}.</div>
      <div className="mt-3"><b>Điều khoản:</b><div className="whitespace-pre-line">{q.terms}</div><div>- Báo giá có hiệu lực đến ngày {fmtDate(q.validUntil)}.</div></div>
      <div className="mt-6 grid grid-cols-2 text-center">
        <div><div className="font-bold">XÁC NHẬN CỦA KHÁCH HÀNG</div></div>
        <div><div className="font-bold">ĐẠI DIỆN {c.name.toUpperCase()}</div><div className="mt-20 font-bold">{c.director}</div></div>
      </div>
    </Shell>
  );
}

function VoucherPrint({ id }: { id: string }) {
  const { vouchers, partners, settings, products } = useStore();
  const v = vouchers.find((x) => x.id === id);
  if (!v) return <div className="p-8">Không tìm thấy phiếu</div>;
  const c = settings.company;
  const out = v.kind === 'out';
  const stock = new Map(computeStock(products, vouchers.filter((x) => x.id !== v.id), v.date).map((r) => [r.product.id, r.avgCost]));
  const rows = v.lines.map((l) => ({ ...l, code: products.find((p) => p.id === l.productId)?.code ?? '', p: out ? stock.get(l.productId) ?? 0 : l.price }));
  const total = rows.reduce((a, r) => a + Math.round(r.qty * r.p), 0);
  const partner = partners.find((p) => p.id === v.partnerId);
  return (
    <Shell title={`${out ? 'Phiếu xuất kho' : 'Phiếu nhập kho'} ${v.no}`}>
      <div className="flex justify-between gap-4">
        <div><div className="font-bold">Đơn vị: {c.name}</div><div>Địa chỉ: {c.address}</div></div>
        <div className="text-center text-[12px]"><div className="font-bold">Mẫu số {out ? '02' : '01'} - VT</div><div className="italic">(Kèm theo Thông tư số 99/2025/TT-BTC<br />của Bộ trưởng Bộ Tài chính)</div></div>
      </div>
      <h1 className="mt-5 text-center text-2xl font-bold">{out ? 'PHIẾU XUẤT KHO' : 'PHIẾU NHẬP KHO'}</h1>
      <div className="text-center italic">{dateLong(v.date)}</div>
      <div className="text-center">Số: {v.no}</div>
      <div className="mt-3 grid gap-0.5">
        <div>- Họ và tên người {out ? 'nhận hàng' : 'giao hàng'}: {[v.receiver, partner?.name].filter((x, i, a) => x && a.indexOf(x) === i).join(' – ')}</div>
        {partner?.address && <div>- Địa chỉ (bộ phận): {partner.address}</div>}
        <div>- Lý do {out ? 'xuất' : 'nhập'} kho: {v.reason}</div>
        <div>- {out ? 'Xuất tại' : 'Nhập tại'} kho: {v.warehouse}</div>
      </div>
      <table className="tbl-doc mt-3">
        <thead>
          <tr><th rowSpan={2}>STT</th><th rowSpan={2}>Tên, nhãn hiệu, quy cách, phẩm chất vật tư, dụng cụ, sản phẩm, hàng hoá</th><th rowSpan={2}>Mã số</th><th rowSpan={2}>ĐVT</th><th colSpan={2}>Số lượng</th><th rowSpan={2}>Đơn giá</th><th rowSpan={2}>Thành tiền</th></tr>
          <tr><th>{out ? 'Yêu cầu' : 'Theo chứng từ'}</th><th>{out ? 'Thực xuất' : 'Thực nhập'}</th></tr>
          <tr className="italic"><th>A</th><th>B</th><th>C</th><th>D</th><th>1</th><th>2</th><th>3</th><th>4</th></tr>
        </thead>
        <tbody>
          {rows.map((r, i) => <tr key={r.id}><td className="text-center">{i + 1}</td><td>{r.name}</td><td className="text-center">{r.code}</td><td className="text-center">{r.unit}</td><td className="text-right">{fmtQty(r.qty)}</td><td className="text-right">{fmtQty(r.qty)}</td><td className="text-right">{fmt(r.p)}</td><td className="text-right">{fmt(Math.round(r.qty * r.p))}</td></tr>)}
          <tr className="font-bold"><td /><td>Cộng</td><td /><td /><td className="text-right">x</td><td className="text-right">x</td><td className="text-right">x</td><td className="text-right">{fmt(total)}</td></tr>
        </tbody>
      </table>
      <div className="mt-2">- Tổng số tiền (viết bằng chữ): <i>{moneyToWords(total)}</i></div>
      <div>- Số chứng từ gốc kèm theo: ............</div>
      <div className="mt-3 text-right italic">{dateLong(v.date)}</div>
      <Sign roles={out ? [{ t: 'Người lập phiếu' }, { t: 'Người nhận hàng', n: v.receiver }, { t: 'Thủ kho', n: c.storekeeper }, { t: 'Kế toán trưởng', n: c.accountant }, { t: 'Giám đốc', n: c.director }]
        : [{ t: 'Người lập phiếu' }, { t: 'Người giao hàng', n: v.receiver }, { t: 'Thủ kho', n: c.storekeeper }, { t: 'Kế toán trưởng', n: c.accountant }]} />
    </Shell>
  );
}

function InvoicePrint({ id }: { id: string }) {
  const { invoices, settings } = useStore();
  const inv = invoices.find((x) => x.id === id);
  if (!inv) return <div className="p-8">Không tìm thấy hoá đơn</div>;
  const c = settings.company;
  const multi = inv.summary.length > 1;
  return (
    <Shell title={`Hoá đơn ${inv.number}`}>
      <div className="relative">
        <div className="absolute inset-0 flex items-center justify-center text-6xl font-bold text-slate-100 -rotate-12 pointer-events-none select-none">BẢN THỂ HIỆN</div>
        <div className="relative">
          <div className="flex items-start justify-between gap-4">
            <div className="w-1/5" />
            <div className="flex-1 text-center"><h1 className="whitespace-nowrap text-2xl font-bold text-red-700">HOÁ ĐƠN GIÁ TRỊ GIA TĂNG</h1><div className="italic">{dateLong(inv.date)}</div>
              {inv.kind !== 'original' && <div className="italic">({inv.kind === 'adjustment' ? 'Điều chỉnh' : 'Thay thế'} cho hoá đơn {inv.relatedNo})</div>}</div>
            <div className="w-1/5 whitespace-nowrap text-right"><div>Ký hiệu: <b>{inv.form}{inv.series}</b></div><div>Số: <b className="text-red-700">{inv.number}</b></div></div>
          </div>
          {inv.lookupCode && <div className="text-center text-[12px]">Mã của cơ quan thuế: {inv.lookupCode}</div>}
          <div className="mt-3 border-t border-black pt-2">
            <div>Đơn vị bán hàng: <b>{c.name}</b></div><div>Mã số thuế: {c.taxCode}</div><div>Địa chỉ: {c.address}</div>
            <div>Điện thoại: {c.phone} {c.bankAccount && ` · Số tài khoản: ${c.bankAccount} - ${c.bankName}`}</div>
          </div>
          <div className="mt-2 border-t border-black pt-2">
            {inv.buyerName && <div>Họ tên người mua hàng: {inv.buyerName}</div>}
            <div>Tên đơn vị: <b>{inv.partnerName}</b></div><div>Mã số thuế: {inv.partnerTaxCode}</div><div>Địa chỉ: {inv.partnerAddress}</div>
            <div>Hình thức thanh toán: {inv.paymentMethod}</div>
          </div>
          <table className="tbl-doc mt-3">
            <thead><tr><th>STT</th><th>Tên hàng hoá, dịch vụ</th><th>ĐVT</th><th>Số lượng</th><th>Đơn giá</th><th>Thành tiền</th>{multi && <th>Thuế suất</th>}{multi && <th>Tiền thuế</th>}</tr>
              <tr className="italic"><th>1</th><th>2</th><th>3</th><th>4</th><th>5</th><th>6 = 4 x 5</th>{multi && <th>7</th>}{multi && <th>8</th>}</tr></thead>
            <tbody>
              {inv.lines.map((l, i) => <tr key={l.id}><td className="text-center">{i + 1}</td><td>{l.name}{l.discountPct ? ` (CK ${l.discountPct}%)` : ''}</td><td className="text-center">{l.unit}</td><td className="text-right">{fmtQty(l.qty)}</td><td className="text-right">{fmt(l.price)}</td><td className="text-right">{fmt(l.amount)}</td>{multi && <td className="text-center">{rateLabel(l.vatRate)}</td>}{multi && <td className="text-right">{fmt(l.vatAmount)}</td>}</tr>)}
            </tbody>
          </table>
          <table className="tbl-doc mt-[-1px]">
            <tbody>
              {multi && inv.summary.map((s) => <tr key={s.rate}><td>Tổng hợp thuế suất {rateLabel(s.rate)}</td><td className="w-40 text-right">{fmt(s.base)}</td><td className="w-40 text-right">{fmt(s.vat)}</td></tr>)}
              <tr><td>Cộng tiền hàng</td><td colSpan={2} className="text-right">{fmt(inv.totalBase)}</td></tr>
              {!multi && <tr><td>Thuế suất GTGT: {inv.summary[0] ? rateLabel(inv.summary[0].rate) : ''} — Tiền thuế GTGT</td><td colSpan={2} className="text-right">{fmt(inv.totalVat)}</td></tr>}
              {multi && <tr><td>Tổng tiền thuế GTGT</td><td colSpan={2} className="text-right">{fmt(inv.totalVat)}</td></tr>}
              <tr className="font-bold"><td>Tổng tiền thanh toán</td><td colSpan={2} className="text-right">{fmt(inv.total)}</td></tr>
            </tbody>
          </table>
          <div className="mt-2">Số tiền viết bằng chữ: <i>{moneyToWords(inv.total)}</i></div>
          {inv.summary.some((s) => s.rate === '8') && <div className="text-[12px] italic">Đã giảm {fmt(Math.round(inv.summary.filter((s) => s.rate === '8').reduce((a, s) => a + s.base, 0) * 2 / 100))} đồng tương ứng 20% mức tỷ lệ để tính thuế giá trị gia tăng theo Nghị quyết số 204/2025/QH15.</div>}
          <div className="mt-6 grid grid-cols-2 text-center"><div><div className="font-bold">Người mua hàng</div><div className="italic text-[12px]">(Chữ ký số (nếu có))</div></div><div><div className="font-bold">Người bán hàng</div><div className="italic text-[12px]">(Chữ ký điện tử, chữ ký số)</div></div></div>
          <div className="mt-10 border-t pt-2 text-center text-[11px] italic text-slate-500">Bản thể hiện tham khảo do phần mềm quản lý tạo ra. Hoá đơn điện tử có giá trị pháp lý được phát hành qua tổ chức cung cấp dịch vụ hoá đơn điện tử.</div>
        </div>
      </div>
    </Shell>
  );
}

function Declaration({ periodKey }: { periodKey: string }) {
  const { settings } = useStore();
  const d = useDeclaration(periodKey);
  const c = settings.company;
  const rows = DECL_ROWS(d);
  const p = d.period;
  return (
    <Shell title={`Tờ khai 01/GTGT ${p.label}`}>
      <div className="flex justify-end text-[12px]"><div className="text-center"><b>Mẫu số: 01/GTGT</b><div className="italic">(Ban hành kèm theo Thông tư số 80/2021/TT-BTC<br />ngày 29 tháng 9 năm 2021 của Bộ trưởng Bộ Tài chính)</div></div></div>
      <div className="mt-2 text-center"><div className="font-bold">CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM</div><div className="font-bold underline underline-offset-4">Độc lập - Tự do - Hạnh phúc</div></div>
      <h1 className="mt-4 text-center text-xl font-bold">TỜ KHAI THUẾ GIÁ TRỊ GIA TĂNG</h1>
      <div className="text-center italic">(Áp dụng đối với người nộp thuế tính thuế theo phương pháp khấu trừ có hoạt động sản xuất kinh doanh)</div>
      <div className="mt-2 text-center">[01a] Tên hoạt động sản xuất kinh doanh: Hoạt động sản xuất kinh doanh thông thường</div>
      <div className="text-center">[01b] Kỳ tính thuế: {p.type === 'quarter' ? `Quý ${p.index} năm ${p.year}` : `Tháng ${p.index} năm ${p.year}`}</div>
      <div className="text-center">[02] Lần đầu: [X] &nbsp;&nbsp; [03] Bổ sung lần thứ: [ ]</div>
      <div className="mt-3">[04] Tên người nộp thuế: <b>{c.name}</b></div>
      <div>[05] Mã số thuế: <b>{c.taxCode}</b></div>
      <div>[06] Tên đại lý thuế (nếu có): ......</div>
      <div>[08] Tên cơ quan thuế quản lý: {c.taxOffice}</div>
      <div className="mt-1 text-right italic">Đơn vị tiền: Đồng Việt Nam</div>
      <table className="tbl-doc mt-1 text-[12.5px]">
        <thead><tr><th>STT / Chỉ tiêu</th><th colSpan={2}>Giá trị HHDV (chưa có thuế GTGT)</th><th colSpan={2}>Thuế GTGT</th></tr></thead>
        <tbody>
          <tr><td className="font-bold">A. Không phát sinh hoạt động mua, bán trong kỳ (đánh dấu "X")</td><td colSpan={2} /><td className="text-center">[21]</td><td className="text-center">{d.c21 ? 'X' : ''}</td></tr>
          <tr><td className="font-bold">B. Thuế GTGT còn được khấu trừ kỳ trước chuyển sang</td><td colSpan={2} /><td className="text-center">[22]</td><td className="text-right">{fmt(d.c22)}</td></tr>
          {rows.slice(2).map((r, i) => r.section ? <tr key={i}><td colSpan={5} className="font-bold">{r.label}</td></tr> : (
            <tr key={i} className={r.bold ? 'font-bold' : ''}><td>{r.label}</td><td className="w-12 text-center">{r.v && `[${r.v}]`}</td><td className="w-32 text-right">{r.vv !== undefined ? fmt(r.vv) : ''}</td><td className="w-12 text-center">{r.t && `[${r.t}]`}</td><td className="w-32 text-right">{r.tv !== undefined ? fmt(r.tv) : ''}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3">Tôi cam đoan số liệu khai trên là đúng và chịu trách nhiệm trước pháp luật về những số liệu đã khai./.</div>
      <div className="mt-4 grid grid-cols-2">
        <div className="text-[12px]"><div className="font-bold">NHÂN VIÊN ĐẠI LÝ THUẾ</div><div>Họ và tên: ......</div><div>Chứng chỉ hành nghề số: ......</div></div>
        <div className="text-center"><div className="italic">......, ngày ...... tháng ...... năm ......</div><div className="font-bold">NGƯỜI NỘP THUẾ hoặc<br />ĐẠI DIỆN HỢP PHÁP CỦA NGƯỜI NỘP THUẾ</div><div className="italic text-[12px]">(Chữ ký, ghi rõ họ tên; chức vụ và đóng dấu (nếu có)/Ký điện tử)</div><div className="mt-16 font-bold">{c.director}</div></div>
      </div>
    </Shell>
  );
}
