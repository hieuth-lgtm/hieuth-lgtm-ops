import { mulQtyPrice, percentOf } from './money';
import type { Line, RateSummary, VatRate } from './types';

export const rateNumber = (r: VatRate): number => (r === 'KCT' || r === 'KKKNT' ? 0 : Number(r));
export const rateLabel = (r: VatRate): string =>
  r === 'KCT' ? 'KCT' : r === 'KKKNT' ? 'KKKNT' : `${r}%`;

/** Tính lại thành tiền, chiết khấu, thuế cho một dòng (thuế tính trên từng dòng, làm tròn đến đồng). */
export function computeLine(l: Line): Line {
  const gross = mulQtyPrice(l.qty, l.price);
  const discount = percentOf(gross, l.discountPct || 0);
  const amount = gross - discount;
  const vatAmount = percentOf(amount, rateNumber(l.vatRate));
  return { ...l, amount, discount, vatAmount };
}

export interface Totals {
  gross: number;
  discount: number;
  base: number;
  vat: number;
  total: number;
  summary: RateSummary[];
}

const RATE_ORDER: VatRate[] = ['10', '8', '5', '0', 'KCT', 'KKKNT'];

export function summarize(lines: Line[]): Totals {
  const map = new Map<VatRate, RateSummary>();
  let gross = 0, discount = 0, base = 0, vat = 0;
  for (const raw of lines) {
    const l = computeLine(raw);
    gross += l.amount + l.discount;
    discount += l.discount;
    base += l.amount;
    vat += l.vatAmount;
    const s = map.get(l.vatRate) ?? { rate: l.vatRate, base: 0, vat: 0 };
    s.base += l.amount;
    s.vat += l.vatAmount;
    map.set(l.vatRate, s);
  }
  const summary = RATE_ORDER.filter((r) => map.has(r)).map((r) => map.get(r)!);
  return { gross, discount, base, vat, total: base + vat, summary };
}

export function totalsFromSummary(summary: RateSummary[]) {
  const base = summary.reduce((a, s) => a + s.base, 0);
  const vat = summary.reduce((a, s) => a + s.vat, 0);
  return { base, vat, total: base + vat };
}
