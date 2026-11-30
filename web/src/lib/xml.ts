import type { Invoice, Line, RateSummary, VatRate } from './types';
import { uid } from './store';
import { computeLine, summarize } from './calc';

const txt = (el: Element | null | undefined, tag: string): string => {
  if (!el) return '';
  const found = el.getElementsByTagName(tag)[0];
  return found?.textContent?.trim() ?? '';
};
const num = (s: string) => {
  const n = Number((s || '0').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export function parseRate(s: string): VatRate {
  const v = (s || '').trim().toUpperCase().replace('%', '');
  if (v === 'KCT') return 'KCT';
  if (v.startsWith('KKKNT')) return 'KKKNT';
  if (v.startsWith('KHAC')) return '10';
  const n = Number(v);
  if (n === 0) return '0';
  if (n === 5) return '5';
  if (n === 8) return '8';
  return '10';
}

export interface ParsedXml {
  invoice: Invoice;
  sellerTaxCode: string;
  buyerTaxCode: string;
}

/**
 * Đọc file XML hoá đơn điện tử theo định dạng chuẩn của Tổng cục Thuế
 * (Quyết định 1450/QĐ-TCT, Thông tư 78/2021/TT-BTC): HDon > DLHDon > TTChung, NDHDon(NBan, NMua, DSHHDVu, TToan).
 */
export function parseInvoiceXml(xml: string, myTaxCode: string): ParsedXml {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('File không phải XML hợp lệ');
  const root = doc.getElementsByTagName('DLHDon')[0];
  if (!root) throw new Error('Không tìm thấy thẻ DLHDon – không phải hoá đơn điện tử chuẩn TT78');
  const tt = root.getElementsByTagName('TTChung')[0];
  const nd = root.getElementsByTagName('NDHDon')[0];
  const nBan = nd?.getElementsByTagName('NBan')[0];
  const nMua = nd?.getElementsByTagName('NMua')[0];
  const sellerTaxCode = txt(nBan, 'MST');
  const buyerTaxCode = txt(nMua, 'MST');
  const clean = (s: string) => s.replace(/[^0-9-]/g, '');
  const mine = clean(myTaxCode);
  const direction: 'in' | 'out' = mine && clean(sellerTaxCode) === mine ? 'out' : 'in';
  const partner = direction === 'in' ? nBan : nMua;

  const lines: Line[] = [];
  const items = nd?.getElementsByTagName('HHDVu') ?? ([] as unknown as HTMLCollectionOf<Element>);
  for (const it of Array.from(items)) {
    const tchat = txt(it, 'TChat') || '1'; // 1 HH, 2 KM, 3 CK thương mại, 4 ghi chú
    if (tchat === '4') continue;
    const qty = num(txt(it, 'SLuong')) || (tchat === '3' ? 1 : 0);
    const price = num(txt(it, 'DGia'));
    let amount = num(txt(it, 'ThTien'));
    if (tchat === '3') amount = -Math.abs(amount); // chiết khấu thương mại ghi giảm
    const rate = parseRate(txt(it, 'TSuat'));
    const base = computeLine({ id: uid(), name: txt(it, 'THHDVu'), unit: txt(it, 'DVTinh'), qty, price, discountPct: 0, vatRate: rate, amount: 0, discount: 0, vatAmount: 0 });
    const tienThue = txt(it, 'TThue');
    // thuế dòng tính trên thành tiền SAU chiết khấu (ThTien), không phải SL × đơn giá
    const pct = rate === '10' ? 10 : rate === '8' ? 8 : rate === '5' ? 5 : 0;
    const lineVat = tienThue ? num(tienThue) : Math.round((amount * pct) / 100);
    lines.push({ ...base, qty: qty || 1, price: price || amount, amount, discount: num(txt(it, 'STCKhau')), vatAmount: lineVat });
  }

  // Tổng hợp theo thuế suất (LTSuat) – dùng số liệu trên hoá đơn để đảm bảo khớp tuyệt đối
  const tToan = nd?.getElementsByTagName('TToan')[0];
  const summary: RateSummary[] = [];
  const lts = tToan?.getElementsByTagName('LTSuat') ?? ([] as unknown as HTMLCollectionOf<Element>);
  for (const l of Array.from(lts)) {
    const rate = parseRate(txt(l, 'TSuat'));
    const ex = summary.find((s) => s.rate === rate);
    const b = num(txt(l, 'ThTien')), v = num(txt(l, 'TThue'));
    if (ex) { ex.base += b; ex.vat += v; } else summary.push({ rate, base: b, vat: v });
  }
  let finalSummary = summary;
  if (!finalSummary.length) {
    // không có bảng tổng hợp: nhóm theo dòng
    const m = new Map<VatRate, RateSummary>();
    lines.forEach((l) => {
      const s = m.get(l.vatRate) ?? { rate: l.vatRate, base: 0, vat: 0 };
      s.base += l.amount; s.vat += l.vatAmount; m.set(l.vatRate, s);
    });
    finalSummary = [...m.values()];
    if (!finalSummary.length) finalSummary = summarize(lines).summary;
  }
  const totalBase = num(txt(tToan, 'TgTCThue')) || finalSummary.reduce((a, s) => a + s.base, 0);
  const totalVat = txt(tToan, 'TgTThue') ? num(txt(tToan, 'TgTThue')) : finalSummary.reduce((a, s) => a + s.vat, 0);
  const total = num(txt(tToan, 'TgTTTBSo')) || totalBase + totalVat;
  const htttRaw = txt(tt, 'HTTToan').toUpperCase();
  const paymentMethod = htttRaw.includes('/') ? 'TM/CK' : htttRaw.includes('CK') || htttRaw.includes('CHUYỂN') ? 'CK' : htttRaw.includes('TM') || htttRaw.includes('TIỀN MẶT') ? 'TM' : 'TM/CK';
  // Thông tin hoá đơn liên quan (TTHDLQuan) – có ở hoá đơn thay thế / điều chỉnh
  const lq = tt?.getElementsByTagName('TTHDLQuan')[0];
  const tchd = txt(lq, 'TCHDon') || txt(tt, 'TCHDon'); // 1 thay thế, 2 điều chỉnh
  const lqNo = txt(lq, 'SHDCLQuan') || txt(tt, 'SHDCLQDon');
  const lqDate = txt(lq, 'NLHDCLQuan').slice(0, 10);
  const relatedNo = lqNo ? `${txt(lq, 'KHMSHDCLQuan')}${txt(lq, 'KHHDCLQuan')} số ${lqNo}${lqDate ? ` ngày ${lqDate.split('-').reverse().join('/')}` : ''}` : undefined;
  const lqNote = txt(lq, 'GChu');
  const cccd = direction === 'out' ? txt(nMua, 'CCCDan') : '';
  const extraNote = [lqNote, cccd && `Người mua cá nhân, CCCD ${cccd}`].filter(Boolean).join('. ');

  const invoice: Invoice = {
    id: uid(), direction,
    form: txt(tt, 'KHMSHDon') || '1',
    series: txt(tt, 'KHHDon'),
    number: txt(tt, 'SHDon'),
    date: (txt(tt, 'NLap') || '').slice(0, 10),
    partnerName: txt(partner, 'Ten') || txt(partner, 'HVTNMHang'),
    partnerTaxCode: txt(partner, 'MST'),
    partnerAddress: txt(partner, 'DChi'),
    buyerName: direction === 'out' ? txt(nMua, 'HVTNMHang') : undefined,
    paymentMethod,
    lines, summary: finalSummary, totalBase, totalVat, total,
    status: 'valid',
    kind: tchd === '1' ? 'replacement' : tchd === '2' ? 'adjustment' : 'original',
    relatedNo,
    deductible: true,
    lookupCode: txt(doc.documentElement, 'MCCQT') || undefined,
    source: 'xml', note: extraNote ? `Nhập từ file XML. ${extraNote}` : 'Nhập từ file XML', createdAt: Date.now(),
  };
  return { invoice, sellerTaxCode, buyerTaxCode };
}
