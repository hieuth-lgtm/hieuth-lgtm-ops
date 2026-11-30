import type { Invoice, Line, Product, StockLine, StockVoucher } from './types';

export interface StockRow {
  product: Product;
  opening: number;
  inQty: number;
  outQty: number;
  qty: number;
  avgCost: number;
  value: number;
  low: boolean;
}

/** Tồn kho = tồn đầu + nhập − xuất; giá vốn bình quân gia quyền cả kỳ. */
export function computeStock(products: Product[], vouchers: StockVoucher[], upTo?: string): StockRow[] {
  const inQ = new Map<string, number>(), inV = new Map<string, number>(), outQ = new Map<string, number>();
  for (const v of vouchers) {
    if (upTo && v.date > upTo) continue;
    for (const l of v.lines) {
      if (v.kind === 'in') {
        inQ.set(l.productId, (inQ.get(l.productId) ?? 0) + l.qty);
        inV.set(l.productId, (inV.get(l.productId) ?? 0) + Math.round(l.qty * l.price));
      } else outQ.set(l.productId, (outQ.get(l.productId) ?? 0) + l.qty);
    }
  }
  return products.filter((p) => !p.isService).map((p) => {
    const opening = p.openingStock || 0;
    const iq = inQ.get(p.id) ?? 0, oq = outQ.get(p.id) ?? 0;
    const totalQ = opening + iq;
    const totalV = opening * p.costPrice + (inV.get(p.id) ?? 0);
    const avgCost = totalQ > 0 ? Math.round(totalV / totalQ) : p.costPrice;
    const qty = Math.round((opening + iq - oq) * 1000) / 1000;
    return { product: p, opening, inQty: iq, outQty: oq, qty, avgCost, value: Math.round(qty * avgCost), low: qty <= (p.minStock || 0) };
  });
}

/** Dòng hoá đơn là dịch vụ (không quản lý tồn kho): thuê máy chủ, phí, cước... */
export function isServiceLine(l: Pick<Line, 'name' | 'unit'>, product?: Product): boolean {
  if (product?.isService) return true;
  const unit = (l.unit || '').trim().toLowerCase();
  if (['tháng', 'năm', 'ngày', 'giờ', 'lần', 'gói', 'kỳ', 'lượt', 'chuyến', 'tháng/lần'].includes(unit)) return true;
  return /(dịch vụ|cước|phí |thuê |bản quyền|license|subscription|cloud server|hosting|tên miền)/i.test(l.name || '');
}

const norm = (x: string) => (x || '').trim().toLowerCase().replace(/\s+/g, ' ');

export interface InvoiceStockPlan {
  /** Hàng nhập kho (số lượng dương) */
  inLines: { line: Line; product?: Product }[];
  /** Hàng trả lại người bán (dòng âm – HĐ điều chỉnh giảm) */
  outLines: { line: Line; product?: Product }[];
  services: Line[];
}

/** Tách dòng hoá đơn mua vào thành: nhập kho, xuất trả lại, dịch vụ (bỏ qua). */
export function planInvoiceStock(inv: Invoice, products: Product[]): InvoiceStockPlan {
  const plan: InvoiceStockPlan = { inLines: [], outLines: [], services: [] };
  for (const l of inv.lines) {
    const product = products.find((x) => x.id === l.productId) ?? products.find((x) => norm(x.name) === norm(l.name));
    if (!l.qty || !l.name) continue;
    if (isServiceLine(l, product)) { plan.services.push(l); continue; }
    const negative = l.qty < 0 || l.amount < 0;
    (negative ? plan.outLines : plan.inLines).push({ line: l, product });
  }
  return plan;
}

export const unitCost = (l: Line) => (l.qty ? Math.abs(Math.round(l.amount / l.qty)) : Math.abs(l.price));

export function toStockLine(l: Line, p: Product, id: string): StockLine {
  return { id, productId: p.id, name: p.name, unit: l.unit || p.unit, qty: Math.abs(l.qty), price: unitCost(l) };
}
