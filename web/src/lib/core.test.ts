import { describe, it, expect } from 'vitest';
import { moneyToWords, mulQtyPrice, percentOf } from './money';
import { computeLine, summarize } from './calc';
import { computeDeclaration } from './tax';
import { makePeriod, dueDate, prevPeriod } from './period';
import { parseInvoiceXml } from './xml';
import { buildSeed } from './seed';
import { defaultSettings } from './store';
import type { Invoice, Line } from './types';

const L = (qty: number, price: number, vatRate: Line['vatRate'], discountPct = 0): Line =>
  computeLine({ id: 'x', name: 'x', unit: '', qty, price, discountPct, vatRate, amount: 0, discount: 0, vatAmount: 0 });

describe('tiền', () => {
  it('nhân số lượng thập phân không sai số', () => {
    expect(mulQtyPrice(1.1, 3)).toBe(3);
    expect(mulQtyPrice(0.5, 5)).toBe(3); // 2.5 → 3
    expect(mulQtyPrice(2.345, 1000)).toBe(2345);
    expect(mulQtyPrice(1250, 2890)).toBe(3_612_500);
  });
  it('phần trăm làm tròn đúng', () => {
    expect(percentOf(105, 10)).toBe(11); // 10.5 → 11
    expect(percentOf(1_234_567, 8)).toBe(98_765); // 98765.36
    expect(percentOf(100, 2.5)).toBe(3);
  });
  it('đọc số bằng chữ', () => {
    expect(moneyToWords(0)).toBe('Không đồng');
    expect(moneyToWords(15)).toBe('Mười lăm đồng');
    expect(moneyToWords(21)).toBe('Hai mươi mốt đồng');
    expect(moneyToWords(105)).toBe('Một trăm lẻ năm đồng');
    expect(moneyToWords(1_250_000)).toBe('Một triệu hai trăm năm mươi nghìn đồng');
    expect(moneyToWords(1_000_005)).toBe('Một triệu không trăm lẻ năm đồng');
    expect(moneyToWords(2_000_000_000)).toBe('Hai tỷ đồng');
    expect(moneyToWords(23_650_440)).toBe('Hai mươi ba triệu sáu trăm năm mươi nghìn bốn trăm bốn mươi đồng');
    expect(moneyToWords(1_024_000)).toBe('Một triệu không trăm hai mươi tư nghìn đồng');
  });
});

describe('dòng hàng & tổng hợp', () => {
  it('chiết khấu và thuế', () => {
    const l = L(5, 21_500_000, '10', 3);
    expect(l.discount).toBe(3_225_000);
    expect(l.amount).toBe(104_275_000);
    expect(l.vatAmount).toBe(10_427_500);
  });
  it('tổng hợp nhiều thuế suất', () => {
    const t = summarize([L(2, 92_000, '8'), L(1, 185_000, '5'), L(1, 500_000, 'KCT')]);
    expect(t.base).toBe(869_000);
    expect(t.vat).toBe(14_720 + 9_250);
    expect(t.summary.map((s) => s.rate)).toEqual(['8', '5', 'KCT']);
  });
});

describe('kỳ thuế', () => {
  it('quý và hạn nộp', () => {
    const q = makePeriod('quarter', 2026, 4);
    expect(q.from).toBe('2026-10-01');
    expect(q.to).toBe('2026-12-31');
    expect(dueDate(q)).toBe('2027-01-31');
    expect(dueDate(makePeriod('quarter', 2026, 1))).toBe('2026-04-30');
    expect(dueDate(makePeriod('month', 2026, 2))).toBe('2026-03-20');
    expect(prevPeriod(makePeriod('quarter', 2026, 1)).key).toBe('2025-Q4');
  });
});

const inv = (p: Partial<Invoice>): Invoice => ({
  id: Math.random().toString(), direction: 'out', form: '1', series: 'C26TAA', number: '1', date: '2026-10-10', partnerName: 'A', partnerTaxCode: '', partnerAddress: '',
  paymentMethod: 'CK', lines: [], summary: [], totalBase: 0, totalVat: 0, total: 0, status: 'valid', kind: 'original', deductible: true, source: 'manual', note: '', createdAt: 0, ...p,
});

describe('tờ khai 01/GTGT', () => {
  const settings = { ...defaultSettings, firstPeriod: '2026-Q3', openingVatCredit: 1_000_000 };
  const invoices = [
    inv({ direction: 'out', date: '2026-07-05', summary: [{ rate: '10', base: 10_000_000, vat: 1_000_000 }] }),
    inv({ direction: 'in', date: '2026-07-06', summary: [{ rate: '10', base: 30_000_000, vat: 3_000_000 }] }),
    inv({ direction: 'out', date: '2026-10-05', summary: [{ rate: '10', base: 50_000_000, vat: 5_000_000 }, { rate: '8', base: 10_000_000, vat: 800_000 }, { rate: '5', base: 2_000_000, vat: 100_000 }, { rate: '0', base: 1_000_000, vat: 0 }, { rate: 'KCT', base: 500_000, vat: 0 }] }),
    inv({ direction: 'out', date: '2026-10-06', status: 'cancelled', summary: [{ rate: '10', base: 99_000_000, vat: 9_900_000 }] }),
    inv({ direction: 'in', date: '2026-10-07', summary: [{ rate: '10', base: 10_000_000, vat: 1_000_000 }] }),
    inv({ direction: 'in', date: '2026-10-08', deductible: false, summary: [{ rate: '10', base: 4_000_000, vat: 400_000 }] }),
  ];
  it('quý 3: còn được khấu trừ chuyển kỳ sau', () => {
    const d = computeDeclaration(invoices, makePeriod('quarter', 2026, 3), settings, {});
    expect(d.c22).toBe(1_000_000);
    expect(d.c25).toBe(3_000_000);
    expect(d.c36).toBe(-2_000_000);
    expect(d.c41).toBe(3_000_000);
    expect(d.c43).toBe(3_000_000);
    expect(d.c40).toBe(0);
  });
  it('quý 4: lấy [22] từ [43] quý 3, loại hoá đơn huỷ, 8% vào chỉ tiêu 10%', () => {
    const d = computeDeclaration(invoices, makePeriod('quarter', 2026, 4), settings, {});
    expect(d.c22).toBe(3_000_000);
    expect(d.c23).toBe(14_000_000);
    expect(d.c24).toBe(1_400_000);
    expect(d.c25).toBe(1_000_000);
    expect(d.c26).toBe(500_000);
    expect(d.c29).toBe(1_000_000);
    expect(d.c30).toBe(2_000_000);
    expect(d.c31).toBe(100_000);
    expect(d.c32).toBe(60_000_000);
    expect(d.c33).toBe(5_800_000);
    expect(d.c27).toBe(63_000_000);
    expect(d.c28).toBe(5_900_000);
    expect(d.c34).toBe(63_500_000);
    expect(d.c36).toBe(4_900_000);
    expect(d.c40a).toBe(1_900_000);
    expect(d.c40).toBe(1_900_000);
    expect(d.c43).toBe(0);
    expect(d.reduced8Amount).toBe(200_000);
  });
  it('điều chỉnh [37], [38] và đề nghị hoàn [42]', () => {
    const d = computeDeclaration(invoices, makePeriod('quarter', 2026, 3), settings, { '2026-Q3': { c37: 0, c38: 500_000, c39a: 0, c40b: 0, c42: 1_000_000 } });
    expect(d.c41).toBe(3_500_000);
    expect(d.c43).toBe(2_500_000);
  });
  it('dữ liệu mẫu tính được không lỗi', () => {
    const s = buildSeed();
    const d = computeDeclaration(s.invoices, makePeriod('quarter', 2026, 4), s.settings, {});
    expect(d.c35).toBeGreaterThan(0);
    expect(d.c28).toBe(d.c31 + d.c33);
  });
});

describe('XML hoá đơn điện tử', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><HDon><DLHDon Id="data"><TTChung><PBan>2.0.1</PBan><THDon>Hóa đơn giá trị gia tăng</THDon><KHMSHDon>1</KHMSHDon><KHHDon>C26TBB</KHHDon><SHDon>123</SHDon><NLap>2026-10-15</NLap><DVTTe>VND</DVTTe><HTTToan>TM/CK</HTTToan></TTChung>
  <NDHDon><NBan><Ten>CÔNG TY CP ABC</Ten><MST>0100109106</MST><DChi>Hà Nội</DChi></NBan><NMua><Ten>CÔNG TY TÔI</Ten><MST>0108888999</MST><DChi>HN</DChi></NMua>
  <DSHHDVu><HHDVu><TChat>1</TChat><STT>1</STT><THHDVu>Laptop</THHDVu><DVTinh>Chiếc</DVTinh><SLuong>2</SLuong><DGia>18200000</DGia><ThTien>36400000</ThTien><TSuat>10%</TSuat></HHDVu>
  <HHDVu><TChat>1</TChat><STT>2</STT><THHDVu>Chuột</THHDVu><DVTinh>Chiếc</DVTinh><SLuong>3</SLuong><DGia>333333</DGia><ThTien>999999</ThTien><TSuat>8%</TSuat></HHDVu></DSHHDVu>
  <TToan><THTTLTSuat><LTSuat><TSuat>10%</TSuat><ThTien>36400000</ThTien><TThue>3640000</TThue></LTSuat><LTSuat><TSuat>8%</TSuat><ThTien>999999</ThTien><TThue>80000</TThue></LTSuat></THTTLTSuat>
  <TgTCThue>37399999</TgTCThue><TgTThue>3720000</TgTThue><TgTTTBSo>41119999</TgTTTBSo></TToan></NDHDon></DLHDon><MCCQT>00ABCDEF</MCCQT></HDon>`;
  it('đọc đúng chiều, số liệu và giữ số thuế gốc', () => {
    const { invoice } = parseInvoiceXml(xml, '0108888999');
    expect(invoice.direction).toBe('in');
    expect(invoice.series).toBe('C26TBB');
    expect(invoice.number).toBe('123');
    expect(invoice.partnerTaxCode).toBe('0100109106');
    expect(invoice.lines.length).toBe(2);
    expect(invoice.summary).toEqual([{ rate: '10', base: 36_400_000, vat: 3_640_000 }, { rate: '8', base: 999_999, vat: 80_000 }]);
    expect(invoice.total).toBe(41_119_999);
    expect(invoice.lookupCode).toBe('00ABCDEF');
  });
  it('nhận diện hoá đơn bán ra', () => {
    expect(parseInvoiceXml(xml, '0100109106').invoice.direction).toBe('out');
  });
});
