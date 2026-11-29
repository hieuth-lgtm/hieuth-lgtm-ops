export interface Period {
  key: string; // 2026-Q3 | 2026-M07
  type: 'quarter' | 'month';
  year: number;
  index: number; // quý 1-4 hoặc tháng 1-12
  from: string; // yyyy-mm-dd
  to: string;
  label: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate();

export function makePeriod(type: 'quarter' | 'month', year: number, index: number): Period {
  if (type === 'quarter') {
    const m1 = (index - 1) * 3 + 1;
    const m3 = m1 + 2;
    return {
      key: `${year}-Q${index}`, type, year, index,
      from: `${year}-${pad(m1)}-01`, to: `${year}-${pad(m3)}-${lastDay(year, m3)}`,
      label: `Quý ${index}/${year}`,
    };
  }
  return {
    key: `${year}-M${pad(index)}`, type, year, index,
    from: `${year}-${pad(index)}-01`, to: `${year}-${pad(index)}-${lastDay(year, index)}`,
    label: `Tháng ${index}/${year}`,
  };
}

export function parsePeriodKey(key: string): Period {
  const [y, rest] = key.split('-');
  const type = rest.startsWith('Q') ? 'quarter' : 'month';
  return makePeriod(type, Number(y), Number(rest.slice(1)));
}

export function prevPeriod(p: Period): Period {
  const max = p.type === 'quarter' ? 4 : 12;
  return p.index === 1 ? makePeriod(p.type, p.year - 1, max) : makePeriod(p.type, p.year, p.index - 1);
}

export function periodOf(date: string, type: 'quarter' | 'month'): Period {
  const [y, m] = date.split('-').map(Number);
  return makePeriod(type, y, type === 'quarter' ? Math.floor((m - 1) / 3) + 1 : m);
}

export const inPeriod = (date: string, p: Period) => date >= p.from && date <= p.to;

/** Hạn nộp tờ khai: ngày cuối của tháng đầu quý sau (quý) / ngày 20 tháng sau (tháng) */
export function dueDate(p: Period): string {
  if (p.type === 'quarter') {
    const y = p.index === 4 ? p.year + 1 : p.year;
    const m = p.index === 4 ? 1 : p.index * 3 + 1;
    return `${y}-${pad(m)}-${lastDay(y, m)}`;
  }
  const y = p.index === 12 ? p.year + 1 : p.year;
  const m = p.index === 12 ? 1 : p.index + 1;
  return `${y}-${pad(m)}-20`;
}

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const addDays = (date: string, days: number) => {
  const d = new Date(date + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const fmtDate = (s?: string) => (s ? s.split('-').reverse().join('/') : '');
