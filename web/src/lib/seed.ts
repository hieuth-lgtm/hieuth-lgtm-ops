import type { Data } from './store';
import { defaultSettings, uid, buildInvoiceTotals } from './store';
import { computeLine } from './calc';
import type { Invoice, Line, Order, Partner, Product, Quote, StockVoucher, VatRate } from './types';
import { addDays, today } from './period';

const P = (code: string, name: string, unit: string, category: string, salePrice: number, costPrice: number, vatRate: VatRate, openingStock: number, minStock = 5, isService = false): Product =>
  ({ id: uid(), code, name, unit, category, salePrice, costPrice, vatRate, openingStock, minStock, isService });

export function buildSeed(): Data {
  const products: Product[] = [
    P('LT001', 'Laptop Dell Latitude 5440 i5/16GB/512GB', 'Chiếc', 'Máy tính', 21_500_000, 18_200_000, '10', 12, 3),
    P('LT002', 'MacBook Air M3 13" 16GB/512GB', 'Chiếc', 'Máy tính', 32_900_000, 29_100_000, '10', 6, 2),
    P('MH001', 'Màn hình LG 27" 4K UltraFine', 'Chiếc', 'Màn hình', 8_490_000, 6_950_000, '8', 20, 5),
    P('PK001', 'Chuột không dây Logitech MX Master 3S', 'Chiếc', 'Phụ kiện', 2_350_000, 1_780_000, '8', 45, 10),
    P('PK002', 'Bàn phím cơ Keychron K8 Pro', 'Chiếc', 'Phụ kiện', 2_890_000, 2_150_000, '8', 30, 8),
    P('MI001', 'Máy in Canon LBP 2900', 'Chiếc', 'Máy in', 3_950_000, 3_200_000, '10', 8, 3),
    P('GI001', 'Giấy in A4 Double A 80gsm', 'Ram', 'Văn phòng phẩm', 92_000, 74_000, '8', 300, 50),
    P('SA001', 'Sách "Kế toán doanh nghiệp thực hành"', 'Cuốn', 'Sách', 185_000, 120_000, '5', 40, 10),
    P('DV001', 'Dịch vụ cài đặt & bảo trì máy tính', 'Lần', 'Dịch vụ', 500_000, 0, '10', 0, 0, true),
    P('DV002', 'Phí vận chuyển nội thành', 'Chuyến', 'Dịch vụ', 150_000, 0, '8', 0, 0, true),
  ];
  const mk = (type: Partner['type'], code: string, name: string, taxCode: string, address: string, phone: string, contact: string): Partner =>
    ({ id: uid(), type, code, name, taxCode, address, phone, email: '', contact });
  const partners: Partner[] = [
    mk('customer', 'KH001', 'Công ty CP Công nghệ Ánh Dương', '0109876543', 'Số 12 Duy Tân, Cầu Giấy, Hà Nội', '0901 234 567', 'Nguyễn Minh Anh'),
    mk('customer', 'KH002', 'Công ty TNHH Thương mại Bình Minh', '0312345678', '45 Lê Lợi, Bến Nghé, Quận 1, TP. Hồ Chí Minh', '0912 345 678', 'Trần Thu Hà'),
    mk('customer', 'KH003', 'Trường THPT Nguyễn Trãi', '0101112223', '27 Trần Phú, Ba Đình, Hà Nội', '024 3823 4567', 'Phạm Văn Long'),
    mk('customer', 'KH004', 'Công ty TNHH Kiến trúc Xanh', '0401234567', '88 Bạch Đằng, Hải Châu, Đà Nẵng', '0935 111 222', 'Lê Thảo'),
    mk('customer', 'KH005', 'Khách lẻ', '', '', '', ''),
    mk('supplier', 'NCC01', 'Công ty CP Phân phối Tin học Miền Bắc', '0100109106', 'Lô A2, KCN Thăng Long, Đông Anh, Hà Nội', '024 3999 8888', 'Phòng kinh doanh'),
    mk('supplier', 'NCC02', 'Công ty TNHH Văn phòng phẩm Hồng Hà', '0100100103', '25 Lý Thường Kiệt, Hoàn Kiếm, Hà Nội', '024 3826 1111', 'Chị Mai'),
    mk('supplier', 'NCC03', 'Công ty Điện lực Cầu Giấy', '0100101114-012', '158 Cầu Giấy, Hà Nội', '1900 1288', ''),
  ];
  const cust = partners.filter((p) => p.type === 'customer');
  const sup = partners.filter((p) => p.type === 'supplier');

  const ln = (p: Product, qty: number, discountPct = 0, price = p.salePrice): Line =>
    computeLine({ id: uid(), productId: p.id, name: p.name, unit: p.unit, qty, price, discountPct, vatRate: p.vatRate, amount: 0, discount: 0, vatAmount: 0 });

  const t = today();
  const y = Number(t.slice(0, 4));
  const curQ = Math.floor((Number(t.slice(5, 7)) - 1) / 3);
  const qStart = (q: number) => `${q < 0 ? y - 1 : y}-${String(((q + 4) % 4) * 3 + 1).padStart(2, '0')}-`;
  const prevQ = qStart(curQ - 1);
  const thisQ = qStart(curQ);
  const d = (prefix: string, monthOffset: number, day: number) => {
    const [yy, mm] = prefix.split('-').map(Number);
    return `${yy}-${String(mm + monthOffset).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  };
  const clampToday = (s: string) => (s > t ? t : s);

  const counters: Record<string, number> = {};
  const no = (prefix: string) => {
    counters[prefix] = (counters[prefix] ?? 0) + 1;
    return prefix + String(counters[prefix]).padStart(prefix === 'HD' ? 7 : 5, '0');
  };

  const invoices: Invoice[] = [];
  const vouchers: StockVoucher[] = [];
  const orders: Order[] = [];
  const quotes: Quote[] = [];

  const sale = (date: string, c: Partner, lines: Line[], pay: 'TM' | 'CK' | 'TM/CK' = 'CK') => {
    const order: Order = { id: uid(), no: no('DH'), date, customerId: c.id, lines, note: '', status: 'completed', payments: [], createdAt: Date.now() };
    const inv = buildInvoiceTotals({
      id: uid(), direction: 'out', form: '1', series: `C${String(y).slice(2)}TAA`, number: no('HD').replace('HD', ''), date, partnerId: c.id,
      partnerName: c.name, partnerTaxCode: c.taxCode, partnerAddress: c.address, buyerName: c.contact, paymentMethod: pay,
      lines: lines.map((l) => ({ ...l, id: uid() })), summary: [], totalBase: 0, totalVat: 0, total: 0, status: 'valid', kind: 'original',
      deductible: true, source: 'order', orderId: order.id, note: `Theo đơn hàng ${order.no}`, createdAt: Date.now(),
    });
    order.invoiceId = inv.id;
    order.payments = [{ id: uid(), date, amount: inv.total, method: pay === 'TM' ? 'cash' : 'bank', note: '' }];
    const v: StockVoucher = {
      id: uid(), kind: 'out', no: no('PX'), date, partnerId: c.id, receiver: c.contact, reason: `Xuất bán theo đơn hàng ${order.no}`,
      warehouse: 'Kho chính', orderId: order.id, createdAt: Date.now(),
      lines: lines.filter((l) => !products.find((p) => p.id === l.productId)?.isService).map((l) => ({ id: uid(), productId: l.productId!, name: l.name, unit: l.unit, qty: l.qty, price: 0 })),
    };
    orders.push(order); invoices.push(inv); vouchers.push(v);
  };
  const purchase = (date: string, s: Partner, lines: Line[], pay: 'TM' | 'CK' = 'CK', stock = true, deductible = true) => {
    const inv = buildInvoiceTotals({
      id: uid(), direction: 'in', form: '1', series: 'C' + String(y).slice(2) + 'TBB', number: String(1000 + invoices.length * 7), date, partnerId: s.id,
      partnerName: s.name, partnerTaxCode: s.taxCode, partnerAddress: s.address, paymentMethod: pay, lines, summary: [], totalBase: 0, totalVat: 0,
      total: 0, status: 'valid', kind: 'original', deductible, source: 'manual', note: deductible ? '' : 'Thanh toán tiền mặt từ 5 triệu: không khấu trừ', createdAt: Date.now(),
    });
    invoices.push(inv);
    if (stock) vouchers.push({
      id: uid(), kind: 'in', no: no('PN'), date, partnerId: s.id, receiver: '', reason: `Nhập kho theo hoá đơn ${inv.series} số ${inv.number}`,
      warehouse: 'Kho chính', invoiceId: inv.id, createdAt: Date.now(),
      lines: lines.map((l) => ({ id: uid(), productId: l.productId!, name: l.name, unit: l.unit, qty: l.qty, price: l.price })),
    });
  };
  const [lt1, lt2, mh, chuot, phim, mayin, giay, sach, dv, ship] = products;

  // Quý trước
  purchase(d(prevQ, 0, 5), sup[0], [ln(lt1, 10, 0, lt1.costPrice), ln(mh, 15, 0, mh.costPrice), ln(chuot, 30, 0, chuot.costPrice)]);
  purchase(d(prevQ, 0, 8), sup[1], [ln(giay, 200, 0, giay.costPrice), ln(sach, 30, 0, sach.costPrice)]);
  sale(d(prevQ, 0, 15), cust[0], [ln(lt1, 5, 3), ln(mh, 5), ln(chuot, 5), ln(dv, 2)]);
  sale(d(prevQ, 1, 3), cust[1], [ln(lt2, 2), ln(phim, 4), ln(ship, 1)]);
  purchase(d(prevQ, 1, 10), sup[2], [computeLine({ id: uid(), name: 'Tiền điện tháng', unit: 'kWh', qty: 1250, price: 2_890, discountPct: 0, vatRate: '8', amount: 0, discount: 0, vatAmount: 0 })], 'CK', false);
  sale(d(prevQ, 1, 20), cust[2], [ln(giay, 50), ln(sach, 25, 5), ln(mayin, 2)], 'TM/CK');
  sale(d(prevQ, 2, 12), cust[3], [ln(lt1, 3), ln(mh, 6), ln(phim, 6), ln(dv, 1)]);
  purchase(d(prevQ, 2, 18), sup[0], [ln(lt2, 4, 0, lt2.costPrice), ln(phim, 10, 0, phim.costPrice)]);

  // Quý này
  purchase(clampToday(d(thisQ, 0, 4)), sup[0], [ln(lt1, 8, 0, lt1.costPrice), ln(mayin, 5, 0, mayin.costPrice)]);
  sale(clampToday(d(thisQ, 0, 9)), cust[0], [ln(lt2, 3), ln(chuot, 10, 2), ln(ship, 1)]);
  sale(clampToday(d(thisQ, 0, 22)), cust[4], [ln(chuot, 2), ln(giay, 10)], 'TM');
  purchase(clampToday(d(thisQ, 1, 2)), sup[1], [ln(giay, 100, 0, giay.costPrice)], 'TM', true, false);
  sale(clampToday(d(thisQ, 1, 6)), cust[1], [ln(lt1, 4, 2), ln(mh, 4), ln(dv, 4)]);
  purchase(clampToday(d(thisQ, 1, 10)), sup[2], [computeLine({ id: uid(), name: 'Tiền điện tháng', unit: 'kWh', qty: 1380, price: 2_890, discountPct: 0, vatRate: '8', amount: 0, discount: 0, vatAmount: 0 })], 'CK', false);

  // Báo giá và đơn đang xử lý
  const q1: Quote = { id: uid(), no: no('BG'), date: addDays(t, -3), validUntil: addDays(t, 12), customerId: cust[3].id, lines: [ln(lt2, 5, 5), ln(mh, 5, 5), ln(phim, 5), ln(dv, 5)], note: 'Trang bị phòng thiết kế mới', terms: defaultSettings.defaultQuoteTerms, status: 'sent', createdAt: Date.now() };
  const q2: Quote = { id: uid(), no: no('BG'), date: addDays(t, -1), validUntil: addDays(t, 14), customerId: cust[2].id, lines: [ln(mayin, 4), ln(giay, 100, 3), ln(ship, 1)], note: '', terms: defaultSettings.defaultQuoteTerms, status: 'draft', createdAt: Date.now() };
  quotes.push(q1, q2);
  orders.push({ id: uid(), no: no('DH'), date: t, customerId: cust[0].id, lines: [ln(lt1, 2), ln(chuot, 2), ln(phim, 2)], note: 'Giao trước 17h', status: 'confirmed', payments: [], createdAt: Date.now() });

  const sortDesc = <T extends { date: string }>(a: T[]) => a.sort((x, z) => z.date.localeCompare(x.date));
  return {
    products, partners,
    quotes: sortDesc(quotes), orders: sortDesc(orders), vouchers: sortDesc(vouchers), invoices: sortDesc(invoices),
    settings: {
      ...defaultSettings,
      firstPeriod: `${curQ - 1 < 0 ? y - 1 : y}-Q${((curQ + 3) % 4) + 1}`,
      openingVatCredit: 3_250_000,
      company: {
        ...defaultSettings.company,
        name: 'CÔNG TY TNHH GIẢI PHÁP SỐ VIỆT (DỮ LIỆU MẪU)', taxCode: '0108888999', address: 'Tầng 5, 18 Tam Trinh, Hai Bà Trưng, Hà Nội',
        phone: '024 3999 1234', email: 'ketoan@vietso.vn', bankAccount: '0011 0045 67890', bankName: 'Vietcombank – CN Hà Nội',
        director: 'Đỗ Quang Huy', accountant: 'Vũ Thị Lan', storekeeper: 'Ngô Văn Tùng', taxOffice: 'Thuế cơ sở 2 thành phố Hà Nội',
        invoiceSeries: `C${String(y).slice(2)}TAA`,
      },
    },
    taxInputs: {}, counters,
  };
}
