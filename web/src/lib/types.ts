export type VatRate = '0' | '5' | '8' | '10' | 'KCT' | 'KKKNT';
export const VAT_RATES: { value: VatRate; label: string }[] = [
  { value: '10', label: '10%' },
  { value: '8', label: '8% (giảm 2%)' },
  { value: '5', label: '5%' },
  { value: '0', label: '0%' },
  { value: 'KCT', label: 'Không chịu thuế' },
  { value: 'KKKNT', label: 'Không kê khai, nộp thuế' },
];

export interface Product {
  id: string;
  code: string;
  name: string;
  unit: string;
  category: string;
  salePrice: number;
  costPrice: number;
  vatRate: VatRate;
  openingStock: number;
  minStock: number;
  isService?: boolean;
}

export type PartnerType = 'customer' | 'supplier' | 'both';
export interface Partner {
  id: string;
  type: PartnerType;
  code: string;
  name: string;
  taxCode: string;
  address: string;
  phone: string;
  email: string;
  contact: string;
}

export interface Line {
  id: string;
  productId?: string;
  name: string;
  unit: string;
  qty: number;
  price: number;
  discountPct: number;
  vatRate: VatRate;
  /** Thành tiền trước thuế sau chiết khấu (VND, số nguyên) */
  amount: number;
  discount: number;
  vatAmount: number;
}

export interface RateSummary {
  rate: VatRate;
  base: number;
  vat: number;
}

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | 'converted';
export interface Quote {
  id: string;
  no: string;
  date: string;
  validUntil: string;
  customerId: string;
  lines: Line[];
  note: string;
  terms: string;
  status: QuoteStatus;
  orderId?: string;
  createdAt: number;
}

export type OrderStatus = 'new' | 'confirmed' | 'delivered' | 'completed' | 'cancelled';
export interface Payment {
  id: string;
  date: string;
  amount: number;
  method: 'cash' | 'bank';
  note: string;
}
export interface Order {
  id: string;
  no: string;
  date: string;
  customerId: string;
  lines: Line[];
  note: string;
  status: OrderStatus;
  quoteId?: string;
  invoiceId?: string;
  payments: Payment[];
  createdAt: number;
}

export interface StockLine {
  id: string;
  productId: string;
  name: string;
  unit: string;
  qty: number;
  price: number;
}
export interface StockVoucher {
  id: string;
  kind: 'in' | 'out';
  no: string;
  date: string;
  partnerId: string;
  receiver: string;
  reason: string;
  warehouse: string;
  orderId?: string;
  invoiceId?: string;
  lines: StockLine[];
  createdAt: number;
}

export type InvoiceStatus = 'valid' | 'adjusted' | 'replaced' | 'cancelled';
export type InvoiceKind = 'original' | 'adjustment' | 'replacement';
export interface Invoice {
  id: string;
  direction: 'out' | 'in';
  form: string; // mẫu số / ký hiệu mẫu số: 1
  series: string; // ký hiệu: C26TAA
  number: string;
  date: string;
  partnerId?: string;
  partnerName: string;
  partnerTaxCode: string;
  partnerAddress: string;
  buyerName?: string;
  paymentMethod: 'TM' | 'CK' | 'TM/CK';
  lines: Line[];
  summary: RateSummary[];
  totalBase: number;
  totalVat: number;
  total: number;
  status: InvoiceStatus;
  kind: InvoiceKind;
  relatedNo?: string;
  relatedId?: string;
  deductible: boolean;
  lookupCode?: string;
  source: 'manual' | 'xml' | 'order';
  /** Khoá tệp XML gốc lưu trên máy chủ (Garage/S3) */
  fileKey?: string;
  orderId?: string;
  note: string;
  createdAt: number;
}

export interface Company {
  name: string;
  taxCode: string;
  address: string;
  phone: string;
  email: string;
  bankAccount: string;
  bankName: string;
  director: string;
  accountant: string;
  storekeeper: string;
  taxOffice: string;
  invoiceForm: string;
  invoiceSeries: string;
  logo?: string;
}

export interface TaxPeriodInput {
  c22?: number; // ghi đè thuế còn được khấu trừ kỳ trước
  c37: number;
  c38: number;
  c39a: number;
  c40b: number;
  c42: number;
}

export interface Settings {
  company: Company;
  openingVatCredit: number; // [22] của kỳ đầu tiên sử dụng phần mềm
  firstPeriod: string; // ví dụ 2026-Q1
  periodType: 'quarter' | 'month';
  defaultQuoteTerms: string;
}
