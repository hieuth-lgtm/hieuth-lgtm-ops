const nf = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const nq = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });

export const fmt = (n: number) => nf.format(Math.round(n || 0));
export const fmtQty = (n: number) => nq.format(n || 0);
export const fmtVnd = (n: number) => `${fmt(n)} ₫`;

/** Làm tròn số tiền về đồng (nửa trở lên làm tròn ra xa số 0). */
export function roundVnd(x: number): number {
  const s = Math.sign(x);
  return s * Math.round(Math.abs(x) + 1e-9);
}

/** Tiền = SL × ĐG, SL cho phép 3 chữ số thập phân, tính bằng số nguyên để tránh sai số dấu phẩy động. */
export function mulQtyPrice(qty: number, price: number): number {
  const q = Math.round(qty * 1000);
  const p = Math.round(price);
  return roundVnd((q * p) / 1000);
}

/** amount × pct%  (pct tối đa 2 chữ số thập phân) */
export function percentOf(amount: number, pct: number): number {
  const p = Math.round(pct * 100);
  return roundVnd((Math.round(amount) * p) / 10000);
}

export function parseNum(s: string): number {
  if (!s) return 0;
  // chấp nhận "1.234.567" hoặc "1234567,5"
  const cleaned = s.replace(/\s/g, '').replace(/\./g, '').replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

const digits = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

function readTriple(n: number, full: boolean): string {
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const u = n % 10;
  const out: string[] = [];
  if (full || h > 0) out.push(digits[h], 'trăm');
  if (t > 1) {
    out.push(digits[t], 'mươi');
    if (u === 1) out.push('mốt');
    else if (u === 4) out.push('tư');
    else if (u === 5) out.push('lăm');
    else if (u > 0) out.push(digits[u]);
  } else if (t === 1) {
    out.push('mười');
    if (u === 5) out.push('lăm');
    else if (u > 0) out.push(digits[u]);
  } else if (u > 0) {
    if (full || h > 0) out.push('lẻ');
    out.push(digits[u]);
  }
  return out.join(' ');
}

/** Đọc số tiền bằng chữ tiếng Việt: 1.250.000 → "Một triệu hai trăm năm mươi nghìn đồng" */
export function moneyToWords(amount: number): string {
  let n = Math.round(Math.abs(amount));
  if (n === 0) return 'Không đồng';
  const units = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];
  const groups: number[] = [];
  while (n > 0) {
    groups.push(n % 1000);
    n = Math.floor(n / 1000);
  }
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g === 0) continue;
    const full = i !== groups.length - 1;
    parts.push(readTriple(g, full) + (units[i] ? ' ' + units[i] : ''));
  }
  let res = parts.join(' ').replace(/\s+/g, ' ').trim();
  res = res.charAt(0).toUpperCase() + res.slice(1) + ' đồng';
  return (amount < 0 ? 'Âm ' + res.charAt(0).toLowerCase() + res.slice(1) : res);
}
