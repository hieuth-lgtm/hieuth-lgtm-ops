import { create, type StateCreator } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Invoice, Line, Order, Partner, Product, Quote, Settings, StockVoucher, TaxPeriodInput } from './types';
import { computeLine, summarize } from './calc';
import { today } from './period';
import { planInvoiceStock, toStockLine, unitCost } from './stock';

/** Bản chạy với máy chủ (VITE_SERVER=1): dữ liệu lấy từ API, không lưu localStorage. */
export const SERVER_MODE = !!import.meta.env.VITE_SERVER;
/** Được bật khi thay toàn bộ dữ liệu (khôi phục/nạp mẫu/xoá hết) để lớp đồng bộ gửi /api/import. */
export const bulk = { pending: false };

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export interface Data {
  products: Product[];
  partners: Partner[];
  quotes: Quote[];
  orders: Order[];
  vouchers: StockVoucher[];
  invoices: Invoice[];
  settings: Settings;
  taxInputs: Record<string, TaxPeriodInput>;
  counters: Record<string, number>;
}

type Coll = 'products' | 'partners' | 'quotes' | 'orders' | 'vouchers' | 'invoices';
type Item<C extends Coll> = Data[C][number];

interface Actions {
  upsert: <C extends Coll>(c: C, item: Item<C>) => void;
  remove: (c: Coll, id: string) => void;
  nextNo: (prefix: string, peek?: boolean) => string;
  setSettings: (s: Partial<Settings>) => void;
  setTaxInput: (key: string, v: TaxPeriodInput) => void;
  quoteToOrder: (quoteId: string) => string | undefined;
  orderToVoucher: (orderId: string) => string | undefined;
  orderToInvoice: (orderId: string) => string | undefined;
  invoiceToStockIn: (invoiceId: string) => string | undefined;
  replaceAll: (d: Partial<Data>) => void;
  reset: () => void;
}

export const defaultSettings: Settings = {
  company: {
    name: 'CÔNG TY TNHH CỦA BẠN',
    taxCode: '',
    address: '',
    phone: '',
    email: '',
    bankAccount: '',
    bankName: '',
    director: '',
    accountant: '',
    storekeeper: '',
    taxOffice: '',
    invoiceForm: '1',
    invoiceSeries: 'C26TAA',
  },
  openingVatCredit: 0,
  firstPeriod: `${new Date().getFullYear()}-Q1`,
  periodType: 'quarter',
  defaultQuoteTerms:
    '- Giá trên đã bao gồm chi phí vận chuyển trong nội thành.\n- Thanh toán: chuyển khoản trong vòng 07 ngày kể từ ngày giao hàng.\n- Báo giá có hiệu lực trong thời hạn ghi trên.',
};

export const emptyData: Data = {
  products: [], partners: [], quotes: [], orders: [], vouchers: [], invoices: [],
  settings: defaultSettings, taxInputs: {}, counters: {},
};

export const newLine = (p?: Product): Line =>
  computeLine({
    id: uid(), productId: p?.id, name: p?.name ?? '', unit: p?.unit ?? '',
    qty: 1, price: p?.salePrice ?? 0, discountPct: 0, vatRate: p?.vatRate ?? '10',
    amount: 0, discount: 0, vatAmount: 0,
  });

export function buildInvoiceTotals(inv: Invoice): Invoice {
  if (inv.source === 'xml') return inv; // giữ nguyên số liệu trên hoá đơn điện tử gốc
  const lines = inv.lines.map(computeLine);
  const t = summarize(lines);
  return { ...inv, lines, summary: t.summary, totalBase: t.base, totalVat: t.vat, total: t.total };
}

type Creator = StateCreator<Data & Actions>;
const maybePersist = (f: Creator): Creator =>
  SERVER_MODE ? f : (persist(f, { name: 'sobanhang-v1', version: 1 }) as unknown as Creator);

export const useStore = create<Data & Actions>()(
  maybePersist(
    (set, get) => ({
      ...emptyData,
      upsert: (c, item) =>
        set((s) => {
          const list = s[c] as { id: string }[];
          const i = list.findIndex((x) => x.id === (item as { id: string }).id);
          const next = i >= 0 ? list.map((x, j) => (j === i ? item : x)) : [item, ...list];
          return { [c]: next } as Partial<Data>;
        }),
      remove: (c, id) => set((s) => ({ [c]: (s[c] as { id: string }[]).filter((x) => x.id !== id) }) as Partial<Data>),
      nextNo: (prefix, peek) => {
        const n = (get().counters[prefix] ?? 0) + 1;
        if (!peek) set((s) => ({ counters: { ...s.counters, [prefix]: n } }));
        return prefix + String(n).padStart(prefix === 'HD' ? 7 : 5, '0');
      },
      setSettings: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),
      setTaxInput: (key, v) => set((s) => ({ taxInputs: { ...s.taxInputs, [key]: v } })),

      quoteToOrder: (quoteId) => {
        const s = get();
        const q = s.quotes.find((x) => x.id === quoteId);
        if (!q) return;
        if (q.orderId && s.orders.some((o) => o.id === q.orderId)) return q.orderId;
        const order: Order = {
          id: uid(), no: s.nextNo('DH'), date: today(), customerId: q.customerId,
          lines: q.lines.map((l) => ({ ...l, id: uid() })), note: q.note, status: 'new',
          quoteId: q.id, payments: [], createdAt: Date.now(),
        };
        set((st) => ({
          orders: [order, ...st.orders],
          quotes: st.quotes.map((x) => (x.id === q.id ? { ...x, status: 'converted', orderId: order.id } : x)),
        }));
        return order.id;
      },

      orderToVoucher: (orderId) => {
        const s = get();
        const o = s.orders.find((x) => x.id === orderId);
        if (!o) return;
        const existing = s.vouchers.find((v) => v.orderId === o.id && v.kind === 'out');
        if (existing) return existing.id;
        const cust = s.partners.find((p) => p.id === o.customerId);
        // đơn chỉ có dịch vụ thì không lập phiếu xuất kho rỗng
        const goods = o.lines.filter((l) => l.productId && !s.products.find((p) => p.id === l.productId)?.isService);
        if (!goods.length) return;
        const v: StockVoucher = {
          id: uid(), kind: 'out', no: s.nextNo('PX'), date: today(), partnerId: o.customerId,
          receiver: cust?.contact || cust?.name || '', reason: `Xuất bán theo đơn hàng ${o.no}`,
          warehouse: 'Kho chính', orderId: o.id, createdAt: Date.now(),
          lines: goods
            .map((l) => ({ id: uid(), productId: l.productId!, name: l.name, unit: l.unit, qty: l.qty, price: 0 })),
        };
        set((st) => ({
          vouchers: [v, ...st.vouchers],
          orders: st.orders.map((x) => (x.id === o.id && (x.status === 'new' || x.status === 'confirmed') ? { ...x, status: 'delivered' } : x)),
        }));
        return v.id;
      },

      orderToInvoice: (orderId) => {
        const s = get();
        const o = s.orders.find((x) => x.id === orderId);
        if (!o) return;
        if (o.invoiceId && s.invoices.some((i) => i.id === o.invoiceId)) return o.invoiceId;
        const cust = s.partners.find((p) => p.id === o.customerId);
        const inv = buildInvoiceTotals({
          id: uid(), direction: 'out', form: s.settings.company.invoiceForm, series: s.settings.company.invoiceSeries,
          number: s.nextNo('HD').replace('HD', ''), date: today(), partnerId: o.customerId,
          partnerName: cust?.name ?? '', partnerTaxCode: cust?.taxCode ?? '', partnerAddress: cust?.address ?? '',
          buyerName: cust?.contact, paymentMethod: 'TM/CK', lines: o.lines.map((l) => ({ ...l, id: uid() })),
          summary: [], totalBase: 0, totalVat: 0, total: 0, status: 'valid', kind: 'original',
          deductible: true, source: 'order', orderId: o.id, note: `Theo đơn hàng ${o.no}`, createdAt: Date.now(),
        });
        set((st) => ({
          invoices: [inv, ...st.invoices],
          orders: st.orders.map((x) => (x.id === o.id ? { ...x, invoiceId: inv.id } : x)),
        }));
        return inv.id;
      },

      invoiceToStockIn: (invoiceId) => {
        const s = get();
        const inv = s.invoices.find((x) => x.id === invoiceId);
        if (!inv || inv.direction !== 'in') return;
        const existing = s.vouchers.find((v) => v.invoiceId === inv.id);
        if (existing) return existing.id;
        const products = [...s.products];
        const plan = planInvoiceStock(inv, products);
        const ensure = (l: Line, p?: Product): Product => {
          if (p) return p;
          const found = products.find((x) => x.name.trim().toLowerCase() === l.name.trim().toLowerCase());
          if (found) return found;
          const np: Product = {
            id: uid(), code: 'SP' + String(products.length + 1).padStart(4, '0'), name: l.name, unit: l.unit,
            category: 'Nhập từ hoá đơn', salePrice: 0, costPrice: unitCost(l), vatRate: l.vatRate, openingStock: 0, minStock: 0,
          };
          products.push(np);
          return np;
        };
        const ref = `${inv.series} số ${inv.number} - ${inv.partnerName}`;
        const counters = { ...s.counters };
        const next = (prefix: string) => { counters[prefix] = (counters[prefix] ?? 0) + 1; return prefix + String(counters[prefix]).padStart(5, '0'); };
        const made: StockVoucher[] = [];
        if (plan.inLines.length) made.push({
          id: uid(), kind: 'in', no: next('PN'), date: inv.date, partnerId: inv.partnerId ?? '', receiver: '',
          reason: `Nhập kho theo hoá đơn ${ref}`, warehouse: 'Kho chính', invoiceId: inv.id,
          lines: plan.inLines.map(({ line, product }) => toStockLine(line, ensure(line, product), uid())), createdAt: Date.now(),
        });
        if (plan.outLines.length) made.push({
          id: uid(), kind: 'out', no: next('PX'), date: inv.date, partnerId: inv.partnerId ?? '', receiver: inv.partnerName,
          reason: `Xuất trả lại hàng cho người bán theo hoá đơn điều chỉnh ${ref}${inv.relatedNo ? ` (điều chỉnh HĐ ${inv.relatedNo})` : ''}`,
          warehouse: 'Kho chính', invoiceId: inv.id,
          lines: plan.outLines.map(({ line, product }) => toStockLine(line, ensure(line, product), uid())), createdAt: Date.now(),
        });
        if (!made.length) return;
        set((st) => ({ vouchers: [...made, ...st.vouchers], products, counters }));
        return made[0].id;
      },

      replaceAll: (d) => { bulk.pending = true; set(() => ({ ...emptyData, ...d, settings: { ...defaultSettings, ...(d.settings ?? {}), company: { ...defaultSettings.company, ...(d.settings?.company ?? {}) } } })); },
      reset: () => { bulk.pending = true; set(() => ({ ...emptyData })); },
    }),
  ),
);

export const getData = (): Data => {
  const { products, partners, quotes, orders, vouchers, invoices, settings, taxInputs, counters } = useStore.getState();
  return { products, partners, quotes, orders, vouchers, invoices, settings, taxInputs, counters };
};
