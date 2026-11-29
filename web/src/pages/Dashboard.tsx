import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { TrendingUp, Wallet, Landmark, FileText, ShoppingCart, AlertTriangle, Plus, Receipt } from 'lucide-react';
import { useStore } from '../lib/store';
import { countsForTax, computeDeclaration } from '../lib/tax';
import { summarize } from '../lib/calc';
import { fmt, fmtQty } from '../lib/money';
import { computeStock } from '../lib/stock';
import { fmtDate, inPeriod, makePeriod, periodOf, today, dueDate } from '../lib/period';
import { ORDER_STATUS, QUOTE_STATUS } from '../lib/labels';
import { Badge, Button, Card, Stat } from '../components/ui';

const short = (n: number) => (Math.abs(n) >= 1e9 ? (n / 1e9).toFixed(1).replace('.', ',') + ' tỷ' : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' tr' : fmt(n));

export default function Dashboard() {
  const { invoices, orders, quotes, products, vouchers, partners, settings, taxInputs } = useStore();
  const nav = useNavigate();
  const t = today();
  const month = periodOf(t, 'month');
  const quarter = periodOf(t, 'quarter');
  const outs = invoices.filter((i) => i.direction === 'out' && countsForTax(i));
  const revMonth = outs.filter((i) => inPeriod(i.date, month)).reduce((a, i) => a + i.totalBase, 0);
  const revQuarter = outs.filter((i) => inPeriod(i.date, quarter)).reduce((a, i) => a + i.totalBase, 0);
  const decl = useMemo(() => computeDeclaration(invoices, makePeriod(settings.periodType, quarter.year, settings.periodType === 'quarter' ? quarter.index : month.index), settings, taxInputs), [invoices, settings, taxInputs]); // eslint-disable-line
  const receivable = orders.filter((o) => o.status !== 'cancelled').reduce((a, o) => a + Math.max(0, summarize(o.lines).total - o.payments.reduce((b, p) => b + p.amount, 0)), 0);
  const openQuotes = quotes.filter((q) => q.status === 'sent' || q.status === 'draft' || q.status === 'accepted');
  const openOrders = orders.filter((o) => o.status !== 'completed' && o.status !== 'cancelled');
  const low = computeStock(products, vouchers).filter((r) => r.low);
  const name = (id: string) => partners.find((p) => p.id === id)?.name ?? '';

  const chart = useMemo(() => {
    const [y, m] = t.split('-').map(Number);
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(y, m - 1 - (11 - i), 1);
      const p = makePeriod('month', d.getFullYear(), d.getMonth() + 1);
      const inv = invoices.filter((x) => countsForTax(x) && inPeriod(x.date, p));
      return { name: `T${p.index}/${String(p.year).slice(2)}`, ban: inv.filter((x) => x.direction === 'out').reduce((a, x) => a + x.totalBase, 0), mua: inv.filter((x) => x.direction === 'in').reduce((a, x) => a + x.totalBase, 0) };
    });
  }, [invoices, t]);

  const top = useMemo(() => {
    const m = new Map<string, { name: string; amount: number; qty: number }>();
    outs.filter((i) => inPeriod(i.date, quarter)).forEach((i) => i.lines.forEach((l) => {
      const k = l.productId ?? l.name;
      const x = m.get(k) ?? { name: l.name, amount: 0, qty: 0 };
      x.amount += l.amount; x.qty += l.qty; m.set(k, x);
    }));
    return [...m.values()].sort((a, b) => b.amount - a.amount).slice(0, 5);
  }, [outs, quarter.key]); // eslint-disable-line
  const maxTop = Math.max(1, ...top.map((x) => x.amount));

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Xin chào 👋</h1>
          <p className="text-sm text-slate-500">Tình hình kinh doanh hôm nay, {fmtDate(t)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button icon={<FileText size={16} />} onClick={() => nav('/bao-gia/moi')}>Báo giá mới</Button>
          <Button icon={<ShoppingCart size={16} />} onClick={() => nav('/don-hang/moi')}>Đơn hàng mới</Button>
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => nav('/hoa-don/ban-ra/moi')}>Lập hoá đơn</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={`Doanh thu ${month.label.toLowerCase()}`} value={fmt(revMonth) + ' ₫'} sub="Chưa gồm thuế GTGT" icon={<TrendingUp size={18} />} tone="blue" />
        <Stat label={`Doanh thu ${quarter.label.toLowerCase()}`} value={fmt(revQuarter) + ' ₫'} sub={`${outs.filter((i) => inPeriod(i.date, quarter)).length} hoá đơn bán ra`} icon={<Receipt size={18} />} tone="violet" />
        <Stat label="Công nợ phải thu" value={fmt(receivable) + ' ₫'} sub={`${openOrders.length} đơn đang xử lý`} icon={<Wallet size={18} />} tone="amber" />
        <Stat label={decl.c40 > 0 ? `Thuế GTGT phải nộp (tạm tính)` : 'Thuế GTGT chuyển kỳ sau'} value={fmt(decl.c40 > 0 ? decl.c40 : decl.c43) + ' ₫'} sub={<Link to="/thue" className="text-brand-600">{decl.period.label} · hạn nộp {fmtDate(dueDate(decl.period))} →</Link>} icon={<Landmark size={18} />} tone={decl.c40 > 0 ? 'red' : 'green'} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card title="Doanh số bán ra & mua vào 12 tháng (chưa thuế)" className="xl:col-span-2">
          <div className="h-72">
            <ResponsiveContainer>
              <AreaChart data={chart} margin={{ left: 0, right: 8, top: 8 }}>
                <defs>
                  <linearGradient id="gb" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3366ff" stopOpacity={0.35} /><stop offset="100%" stopColor="#3366ff" stopOpacity={0} /></linearGradient>
                  <linearGradient id="gm" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#10b981" stopOpacity={0.25} /><stop offset="100%" stopColor="#10b981" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={short} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} width={60} />
                <Tooltip formatter={(v: number) => fmt(v) + ' ₫'} contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }} />
                <Area type="monotone" dataKey="ban" name="Bán ra" stroke="#3366ff" strokeWidth={2.5} fill="url(#gb)" />
                <Area type="monotone" dataKey="mua" name="Mua vào" stroke="#10b981" strokeWidth={2} fill="url(#gm)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={`Bán chạy ${quarter.label.toLowerCase()}`}>
          {top.length === 0 ? <div className="py-8 text-center text-sm text-slate-400">Chưa có dữ liệu</div> : (
            <div className="space-y-3">
              {top.map((x, i) => (
                <div key={i}>
                  <div className="flex justify-between gap-2 text-sm"><span className="truncate font-medium">{x.name}</span><span className="num shrink-0 text-slate-600">{short(x.amount)}</span></div>
                  <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-gradient-to-r from-brand-500 to-violet-500" style={{ width: `${(x.amount / maxTop) * 100}%` }} /></div>
                  <div className="mt-0.5 text-xs text-slate-400">SL: {fmtQty(x.qty)}</div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card title="Báo giá đang chờ" pad={false} actions={<Link to="/bao-gia" className="text-sm text-brand-600">Xem tất cả</Link>}>
          {openQuotes.length === 0 ? <div className="p-6 text-center text-sm text-slate-400">Không có</div> : openQuotes.slice(0, 5).map((q) => (
            <Link key={q.id} to={'/bao-gia/' + q.id} className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-sm last:border-0 hover:bg-slate-50">
              <div className="min-w-0"><div className="font-medium">{q.no}</div><div className="truncate text-xs text-slate-500">{name(q.customerId)}</div></div>
              <div className="text-right"><div className="num font-medium">{fmt(summarize(q.lines).total)}</div><Badge color={QUOTE_STATUS[q.status].color}>{QUOTE_STATUS[q.status].label}</Badge></div>
            </Link>
          ))}
        </Card>
        <Card title="Đơn hàng cần xử lý" pad={false} actions={<Link to="/don-hang" className="text-sm text-brand-600">Xem tất cả</Link>}>
          {openOrders.length === 0 ? <div className="p-6 text-center text-sm text-slate-400">Không có</div> : openOrders.slice(0, 5).map((o) => (
            <Link key={o.id} to={'/don-hang/' + o.id} className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-sm last:border-0 hover:bg-slate-50">
              <div className="min-w-0"><div className="font-medium">{o.no}</div><div className="truncate text-xs text-slate-500">{name(o.customerId)}</div></div>
              <div className="text-right"><div className="num font-medium">{fmt(summarize(o.lines).total)}</div><Badge color={ORDER_STATUS[o.status].color}>{ORDER_STATUS[o.status].label}</Badge></div>
            </Link>
          ))}
        </Card>
        <Card title={<span className="flex items-center gap-2"><AlertTriangle size={16} className="text-amber-500" />Cảnh báo tồn kho</span>} pad={false} actions={<Link to="/kho" className="text-sm text-brand-600">Kho</Link>}>
          {low.length === 0 ? <div className="p-6 text-center text-sm text-slate-400">Tồn kho ổn định 👍</div> : low.slice(0, 6).map((r) => (
            <div key={r.product.id} className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-sm last:border-0">
              <span className="truncate">{r.product.name}</span>
              <span className="num shrink-0 font-semibold text-rose-600">{fmtQty(r.qty)} {r.product.unit}</span>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
