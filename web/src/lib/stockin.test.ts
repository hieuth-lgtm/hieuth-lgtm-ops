// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useStore, emptyData } from './store';
import { computeStock, isServiceLine } from './stock';
import type { Invoice, Line } from './types';

const line = (name: string, unit: string, qty: number, amount: number): Line =>
  ({ id: name, name, unit, qty, price: Math.abs(amount / qty), discountPct: 0, vatRate: '8', amount, discount: 0, vatAmount: 0 });
const inv = (id: string, date: string, lines: Line[], extra: Partial<Invoice> = {}): Invoice => ({
  id, direction: 'in', form: '1', series: 'C26TLS', number: id, date, partnerName: 'NCC', partnerTaxCode: '0317818002', partnerAddress: '',
  paymentMethod: 'TM/CK', lines, summary: [], totalBase: lines.reduce((a, l) => a + l.amount, 0), totalVat: 0, total: lines.reduce((a, l) => a + l.amount, 0),
  status: 'valid', kind: 'original', deductible: true, source: 'xml', note: '', createdAt: 1, ...extra,
});

describe('Nhập kho từ hoá đơn mua vào', () => {
  beforeEach(() => useStore.setState({ ...emptyData }));

  it('nhận diện dịch vụ', () => {
    expect(isServiceLine({ name: 'Đăng Ký dịch vụ Cloud Server - Standard', unit: 'Tháng' })).toBe(true);
    expect(isServiceLine({ name: 'Nạp dịch vụ Cloud Server', unit: 'Lần' })).toBe(true);
    expect(isServiceLine({ name: 'Máy khoan cầm tay HUKAN', unit: 'Bộ' })).toBe(false);
  });

  it('nhập hàng, bỏ dịch vụ, không nhập trùng, HĐ điều chỉnh giảm thành phiếu xuất trả', () => {
    const laptop = 'Máy tính xách tay Lenovo Ideapad Slim 5';
    useStore.setState({ invoices: [
      inv('275', '2026-08-18', [line(laptop, 'Cái', 1, 26851852)]),
      inv('310', '2026-09-15', [line(laptop, 'Cái', -1, -26851852)], { kind: 'adjustment', relatedNo: '1C26TLS số 00000275' }),
      inv('cf', '2026-09-28', [line('Đăng Ký dịch vụ Cloud Server', 'Tháng', 12, 1872000)]),
      inv('pa', '2026-08-12', [line('Máy xịt rửa xe', 'Cái', 3, 5820834), line('Máy mài', 'Bộ', 2, 1665278)]),
    ] });
    const s = useStore.getState();
    const v1 = s.invoiceToStockIn('275')!;
    expect(s.invoiceToStockIn('cf')).toBeUndefined();
    s.invoiceToStockIn('pa');
    s.invoiceToStockIn('310');
    expect(useStore.getState().invoiceToStockIn('275')).toBe(v1); // không trùng
    const st = useStore.getState();
    expect(st.vouchers.map((v) => `${v.kind}:${v.no}`).sort()).toEqual(['in:PN00001', 'in:PN00002', 'out:PX00001']);
    expect(st.products).toHaveLength(3);
    const px = st.vouchers.find((v) => v.kind === 'out')!;
    expect(px.lines[0].qty).toBe(1);
    expect(px.reason).toContain('00000275');
    const rows = new Map(computeStock(st.products, st.vouchers).map((r) => [r.product.name, r]));
    expect(rows.get(laptop)!.qty).toBe(0);
    expect(rows.get('Máy xịt rửa xe')!.qty).toBe(3);
    expect(rows.get('Máy xịt rửa xe')!.avgCost).toBe(1940278);
  });

  it('đơn hàng chỉ có dịch vụ thì không lập phiếu xuất kho rỗng', () => {
    useStore.setState({ orders: [{ id: 'o1', no: 'DH00001', date: '2026-11-28', customerId: 'c', note: '', status: 'new', payments: [], createdAt: 1,
      lines: [line('Cung cấp dịch vụ thuê máy chủ ảo Cloud Server', 'Tháng', 36, 22060800)] }] });
    expect(useStore.getState().orderToVoucher('o1')).toBeUndefined();
    expect(useStore.getState().vouchers).toHaveLength(0);
  });
});
