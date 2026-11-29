import type { Invoice, Settings, TaxPeriodInput, VatRate } from './types';
import { Period, inPeriod, prevPeriod, parsePeriodKey, periodOf } from './period';

/** Hoá đơn được đưa vào kê khai: loại hoá đơn đã huỷ và hoá đơn gốc đã bị thay thế. */
export const countsForTax = (i: Invoice) => i.status !== 'cancelled' && i.status !== 'replaced';

export interface Declaration {
  period: Period;
  c21: boolean;
  c22: number; c23: number; c24: number; c25: number;
  c26: number; c27: number; c28: number;
  c29: number; c30: number; c31: number; c32: number; c33: number; c32a: number;
  c34: number; c35: number; c36: number;
  c37: number; c38: number; c39a: number;
  c40a: number; c40b: number; c40: number;
  c41: number; c42: number; c43: number;
  // phụ lục giảm thuế theo Nghị quyết 204/2025/QH15 (8%)
  reduced8Base: number; reduced8Vat: number; reduced8Amount: number;
  outCount: number; inCount: number;
  warnings: string[];
}

const emptyInput: TaxPeriodInput = { c37: 0, c38: 0, c39a: 0, c40b: 0, c42: 0 };

export function computeDeclaration(
  invoices: Invoice[],
  period: Period,
  settings: Settings,
  inputs: Record<string, TaxPeriodInput>,
  depth = 0,
): Declaration {
  const inp = { ...emptyInput, ...(inputs[period.key] ?? {}) };
  const outs = invoices.filter((i) => i.direction === 'out' && countsForTax(i) && inPeriod(i.date, period));
  const ins = invoices.filter((i) => i.direction === 'in' && countsForTax(i) && inPeriod(i.date, period));
  const warnings: string[] = [];

  const sum = (list: Invoice[], rates: VatRate[], f: 'base' | 'vat') =>
    list.reduce((a, inv) => a + inv.summary.filter((s) => rates.includes(s.rate)).reduce((b, s) => b + s[f], 0), 0);

  // ---- [22] thuế GTGT còn được khấu trừ kỳ trước chuyển sang
  let c22: number;
  if (typeof inp.c22 === 'number' && Number.isFinite(inp.c22)) c22 = inp.c22;
  else {
    const firstRaw = parsePeriodKey(settings.firstPeriod || period.key);
    const first = periodOf(firstRaw.from, period.type);
    if (period.key < first.key) c22 = 0;
    else if (period.key === first.key || depth > 60) c22 = settings.openingVatCredit || 0;
    else c22 = computeDeclaration(invoices, prevPeriod(period), settings, inputs, depth + 1).c43;
  }

  // ---- Mua vào
  const allRates: VatRate[] = ['0', '5', '8', '10', 'KCT', 'KKKNT'];
  const c23 = sum(ins, allRates, 'base');
  const c24 = sum(ins, allRates, 'vat');
  const c25 = sum(ins.filter((i) => i.deductible), allRates, 'vat');
  ins.forEach((i) => {
    if (i.deductible && i.total >= 5_000_000 && i.paymentMethod === 'TM')
      warnings.push(`Hoá đơn mua vào số ${i.number} (${i.partnerName}) từ 5 triệu đồng thanh toán tiền mặt: không đủ điều kiện khấu trừ theo Luật thuế GTGT 2024.`);
  });

  // ---- Bán ra
  const c26 = sum(outs, ['KCT'], 'base');
  const c29 = sum(outs, ['0'], 'base');
  const c30 = sum(outs, ['5'], 'base');
  const c31 = sum(outs, ['5'], 'vat');
  // HHDV áp dụng thuế suất 8% được kê khai vào chỉ tiêu thuế suất 10% với số thuế đã giảm
  const c32 = sum(outs, ['10', '8'], 'base');
  const c33 = sum(outs, ['10', '8'], 'vat');
  const c32a = sum(outs, ['KKKNT'], 'base');
  const c27 = c29 + c30 + c32 + c32a;
  const c28 = c31 + c33;
  const c34 = c26 + c27;
  const c35 = c28;
  const c36 = c35 - c25;

  const x = c36 - c22 + inp.c37 - inp.c38 - inp.c39a;
  const c40a = x >= 0 ? x : 0;
  const c40b = Math.min(inp.c40b, c40a);
  const c40 = c40a - c40b;
  const c41 = x < 0 ? -x : 0;
  const c42 = Math.min(inp.c42, c41);
  const c43 = c41 - c42;

  const reduced8Base = sum(outs, ['8'], 'base');
  const reduced8Vat = sum(outs, ['8'], 'vat');
  // Số thuế được giảm = giá trị chưa thuế × 10% × 20%
  const reduced8Amount = Math.round((reduced8Base * 2) / 100);

  return {
    period, c21: outs.length === 0 && ins.length === 0,
    c22, c23, c24, c25, c26, c27, c28, c29, c30, c31, c32, c33, c32a,
    c34, c35, c36, c37: inp.c37, c38: inp.c38, c39a: inp.c39a,
    c40a, c40b, c40, c41, c42, c43,
    reduced8Base, reduced8Vat, reduced8Amount,
    outCount: outs.length, inCount: ins.length, warnings,
  };
}
