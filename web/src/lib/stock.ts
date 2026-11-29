import type { Product, StockVoucher } from './types';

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
