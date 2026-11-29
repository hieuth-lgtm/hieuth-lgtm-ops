import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileText, Plus } from 'lucide-react';
import { useStore } from '../lib/store';
import { summarize } from '../lib/calc';
import { fmt } from '../lib/money';
import { fmtDate, today } from '../lib/period';
import { QUOTE_STATUS } from '../lib/labels';
import { Badge, Button, Card, Empty, PageHeader, SearchInput, Select, matches } from '../components/ui';
import type { QuoteStatus } from '../lib/types';

export default function Quotes() {
  const { quotes, partners } = useStore();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [st, setSt] = useState<'' | QuoteStatus>('');
  const name = (id: string) => partners.find((p) => p.id === id)?.name ?? '';
  const list = quotes.filter((x) => (!st || x.status === st) && matches(q, x.no, name(x.customerId)));
  const t = today();
  return (
    <div>
      <PageHeader title="Báo giá" subtitle="Lập, gửi báo giá và chuyển thành đơn hàng chỉ với 1 cú nhấp" icon={<FileText size={20} />}
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => nav('/bao-gia/moi')}>Tạo báo giá</Button>} />
      <Card pad={false} title={<div className="flex flex-wrap gap-2"><SearchInput value={q} onChange={setQ} placeholder="Số báo giá, khách hàng..." />
        <Select value={st} onChange={(e) => setSt(e.target.value as QuoteStatus)} className="w-auto min-w-[11rem]"><option value="">Tất cả trạng thái</option>{Object.entries(QUOTE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></div>}>
        {list.length === 0 ? <Empty icon={<FileText />} title="Chưa có báo giá" action={<Button variant="primary" onClick={() => nav('/bao-gia/moi')}>Tạo báo giá đầu tiên</Button>} /> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Số</th><th>Ngày</th><th>Khách hàng</th><th>Hiệu lực đến</th><th className="text-right">Tổng tiền</th><th>Trạng thái</th></tr></thead>
              <tbody>
                {list.map((x) => (
                  <tr key={x.id} className="cursor-pointer" onClick={() => nav('/bao-gia/' + x.id)}>
                    <td><Link to={'/bao-gia/' + x.id} className="font-medium text-brand-700">{x.no}</Link></td>
                    <td>{fmtDate(x.date)}</td>
                    <td>{name(x.customerId)}</td>
                    <td className={x.validUntil < t && (x.status === 'sent' || x.status === 'draft') ? 'text-rose-600' : ''}>{fmtDate(x.validUntil)}</td>
                    <td className="text-right font-medium num">{fmt(summarize(x.lines).total)}</td>
                    <td><Badge color={QUOTE_STATUS[x.status].color}>{QUOTE_STATUS[x.status].label}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
