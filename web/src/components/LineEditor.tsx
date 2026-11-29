import { useMemo, useState } from 'react';
import { Plus, Trash2, Search } from 'lucide-react';
import type { Line, VatRate } from '../lib/types';
import { VAT_RATES } from '../lib/types';
import { computeLine, rateLabel, summarize } from '../lib/calc';
import { useStore, newLine } from '../lib/store';
import { fmt, fmtQty, moneyToWords } from '../lib/money';
import { Button, NumberInput, matches, cx } from './ui';
import { computeStock } from '../lib/stock';

export function ProductPicker({ onPick }: { onPick: (id: string) => void }) {
  const products = useStore((s) => s.products);
  const vouchers = useStore((s) => s.vouchers);
  const stock = useMemo(() => new Map(computeStock(products, vouchers).map((r) => [r.product.id, r.qty])), [products, vouchers]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const list = products.filter((p) => matches(q, p.name, p.code, p.category)).slice(0, 30);
  return (
    <div className="relative w-full max-w-md">
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input className="inp pl-9" placeholder="Tìm và thêm hàng hoá (tên, mã)..." value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} />
      {open && list.length > 0 && (
        <div className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          {list.map((p) => (
            <button key={p.id} type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-brand-50"
              onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(p.id); setQ(''); setOpen(false); }}>
              <span className="min-w-0">
                <span className="block truncate font-medium text-slate-800">{p.name}</span>
                <span className="text-xs text-slate-500">{p.code} · {p.unit} · VAT {rateLabel(p.vatRate)}{!p.isService && ` · Tồn: ${fmtQty(stock.get(p.id) ?? 0)}`}</span>
              </span>
              <span className="num shrink-0 text-slate-700">{fmt(p.salePrice)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function LineEditor({ lines, onChange, readOnly, priceField = 'salePrice' }: { lines: Line[]; onChange: (l: Line[]) => void; readOnly?: boolean; priceField?: 'salePrice' | 'costPrice' }) {
  const products = useStore((s) => s.products);
  const t = summarize(lines);
  const set = (id: string, patch: Partial<Line>) => onChange(lines.map((l) => (l.id === id ? computeLine({ ...l, ...patch }) : l)));
  const add = (pid?: string) => {
    const p = products.find((x) => x.id === pid);
    if (p) {
      const ex = lines.find((l) => l.productId === p.id);
      if (ex) return set(ex.id, { qty: ex.qty + 1 });
      const l = newLine(p);
      onChange([...lines, computeLine({ ...l, price: p[priceField] })]);
    } else onChange([...lines, newLine()]);
  };

  return (
    <div>
      {!readOnly && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <ProductPicker onPick={add} />
          <Button icon={<Plus size={16} />} onClick={() => add()}>Dòng tự nhập</Button>
        </div>
      )}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="tbl min-w-[900px]">
          <thead>
            <tr>
              <th className="w-10 text-center">#</th>
              <th>Tên hàng hoá, dịch vụ</th>
              <th className="w-24">ĐVT</th>
              <th className="w-24 text-right">Số lượng</th>
              <th className="w-32 text-right">Đơn giá</th>
              <th className="w-20 text-right">CK %</th>
              <th className="w-32 text-right">Thành tiền</th>
              <th className="w-28">Thuế suất</th>
              <th className="w-28 text-right">Tiền thuế</th>
              {!readOnly && <th className="w-10" />}
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 && (
              <tr><td colSpan={10} className="py-8 text-center text-sm text-slate-400">Chưa có dòng hàng nào. Tìm hàng hoá ở ô phía trên để thêm.</td></tr>
            )}
            {lines.map((l, i) => (
              <tr key={l.id}>
                <td className="text-center text-slate-400">{i + 1}</td>
                <td>{readOnly ? l.name : <input className="inp-cell" value={l.name} onChange={(e) => set(l.id, { name: e.target.value })} placeholder="Tên hàng hoá" />}</td>
                <td>{readOnly ? l.unit : <input className="inp-cell" value={l.unit} onChange={(e) => set(l.id, { unit: e.target.value })} />}</td>
                <td className="text-right num">{readOnly ? fmtQty(l.qty) : <NumberInput cell decimals={3} value={l.qty} onChange={(n) => set(l.id, { qty: n })} />}</td>
                <td className="text-right num">{readOnly ? fmt(l.price) : <NumberInput cell value={l.price} onChange={(n) => set(l.id, { price: n })} />}</td>
                <td className="text-right num">{readOnly ? l.discountPct || '' : <NumberInput cell decimals={2} value={l.discountPct} onChange={(n) => set(l.id, { discountPct: Math.min(100, Math.max(0, n)) })} />}</td>
                <td className="text-right font-medium num">{fmt(l.amount)}</td>
                <td>
                  {readOnly ? rateLabel(l.vatRate) : (
                    <select className="inp-cell" value={l.vatRate} onChange={(e) => set(l.id, { vatRate: e.target.value as VatRate })}>
                      {VAT_RATES.map((r) => <option key={r.value} value={r.value}>{r.value === 'KCT' || r.value === 'KKKNT' ? r.value : r.value + '%'}</option>)}
                    </select>
                  )}
                </td>
                <td className="text-right num text-slate-600">{fmt(l.vatAmount)}</td>
                {!readOnly && (
                  <td><button className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => onChange(lines.filter((x) => x.id !== l.id))}><Trash2 size={15} /></button></td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <TotalsPanel lines={lines} />
      {t.summary.some((s) => s.rate === '8') && (
        <p className="mt-2 text-xs text-slate-500">Hàng hoá thuế suất 8%: đã giảm 20% mức thuế suất (từ 10%) theo Nghị quyết 204/2025/QH15, áp dụng đến hết 31/12/2026.</p>
      )}
    </div>
  );
}

export function TotalsPanel({ lines }: { lines: Line[] }) {
  const t = summarize(lines);
  return (
    <div className="mt-4 flex flex-col gap-4 md:flex-row md:justify-end">
      {t.summary.length > 1 && (
        <div className="rounded-xl border border-slate-200 p-3 text-sm md:w-80">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Tổng hợp theo thuế suất</div>
          {t.summary.map((s) => (
            <div key={s.rate} className="flex justify-between py-0.5 num">
              <span className="text-slate-600">{rateLabel(s.rate)}: {fmt(s.base)}</span>
              <span>{fmt(s.vat)}</span>
            </div>
          ))}
        </div>
      )}
      <div className="rounded-xl bg-slate-50 p-4 text-sm md:w-96">
        <Row label="Cộng tiền hàng" value={fmt(t.gross)} />
        {t.discount > 0 && <Row label="Chiết khấu" value={'−' + fmt(t.discount)} />}
        <Row label="Tiền trước thuế" value={fmt(t.base)} />
        <Row label="Tiền thuế GTGT" value={fmt(t.vat)} />
        <div className="my-2 border-t border-slate-200" />
        <Row label="Tổng thanh toán" value={fmt(t.total) + ' ₫'} strong />
        <div className="mt-1 text-right text-xs italic text-slate-500">{moneyToWords(t.total)}</div>
      </div>
    </div>
  );
}

const Row = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div className={cx('flex justify-between py-0.5', strong && 'text-base font-bold text-brand-700')}>
    <span className={strong ? '' : 'text-slate-600'}>{label}</span>
    <span className="num">{value}</span>
  </div>
);
