import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShoppingCart, Plus } from 'lucide-react';
import { useStore } from '../lib/store';
import { summarize } from '../lib/calc';
import { fmt } from '../lib/money';
import { fmtDate } from '../lib/period';
import { ORDER_STATUS } from '../lib/labels';
import { Badge, Button, Card, Empty, PageHeader, SearchInput, Select, matches } from '../components/ui';
import type { OrderStatus } from '../lib/types';

export default function Orders() {
  const { orders, partners, vouchers, invoices } = useStore();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [st, setSt] = useState<'' | OrderStatus>('');
  const name = (id: string) => partners.find((p) => p.id === id)?.name ?? '';
  const list = orders.filter((x) => (!st || x.status === st) && matches(q, x.no, name(x.customerId)));
  return (
    <div>
      <PageHeader title="Đơn hàng" subtitle="Theo dõi giao hàng, xuất kho, xuất hoá đơn và thu tiền" icon={<ShoppingCart size={20} />}
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => nav('/don-hang/moi')}>Tạo đơn hàng</Button>} />
      <Card pad={false} title={<div className="flex flex-wrap gap-2"><SearchInput value={q} onChange={setQ} placeholder="Số đơn, khách hàng..." />
        <Select value={st} onChange={(e) => setSt(e.target.value as OrderStatus)} className="w-auto min-w-[11rem]"><option value="">Tất cả trạng thái</option>{Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></div>}>
        {list.length === 0 ? <Empty icon={<ShoppingCart />} title="Chưa có đơn hàng" /> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Số đơn</th><th>Ngày</th><th>Khách hàng</th><th className="text-right">Tổng tiền</th><th className="text-right">Còn phải thu</th><th>Xuất kho</th><th>Hoá đơn</th><th>Trạng thái</th></tr></thead>
              <tbody>
                {list.map((o) => {
                  const total = summarize(o.lines).total;
                  const paid = o.payments.reduce((a, p) => a + p.amount, 0);
                  const v = vouchers.find((x) => x.orderId === o.id && x.kind === 'out');
                  const inv = invoices.find((i) => i.id === o.invoiceId);
                  return (
                    <tr key={o.id} className="cursor-pointer" onClick={() => nav('/don-hang/' + o.id)}>
                      <td><Link to={'/don-hang/' + o.id} className="font-medium text-brand-700">{o.no}</Link></td>
                      <td>{fmtDate(o.date)}</td>
                      <td>{name(o.customerId)}</td>
                      <td className="text-right font-medium num">{fmt(total)}</td>
                      <td className={'text-right num ' + (total - paid > 0 ? 'text-amber-600' : 'text-emerald-600')}>{fmt(total - paid)}</td>
                      <td>{v ? <Badge color="green">{v.no}</Badge> : <span className="text-xs text-slate-400">Chưa</span>}</td>
                      <td>{inv ? <Badge color="blue">Số {inv.number}</Badge> : <span className="text-xs text-slate-400">Chưa</span>}</td>
                      <td><Badge color={ORDER_STATUS[o.status].color}>{ORDER_STATUS[o.status].label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
