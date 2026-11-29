import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Warehouse, Plus, Download, AlertTriangle } from 'lucide-react';
import { useStore } from '../lib/store';
import { computeStock } from '../lib/stock';
import { fmt, fmtQty } from '../lib/money';
import { fmtDate } from '../lib/period';
import { downloadCsv } from '../lib/csv';
import { Badge, Button, Card, Empty, PageHeader, SearchInput, Stat, Tabs, matches } from '../components/ui';

export default function Inventory() {
  const { products, vouchers, partners } = useStore();
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as 'ton' | 'xuat' | 'nhap') || 'ton';
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const rows = useMemo(() => computeStock(products, vouchers), [products, vouchers]);
  const totalValue = rows.reduce((a, r) => a + r.value, 0);
  const low = rows.filter((r) => r.low);
  const name = (id: string) => partners.find((p) => p.id === id)?.name ?? '';
  const vlist = vouchers.filter((v) => v.kind === (tab === 'xuat' ? 'out' : 'in') && matches(q, v.no, name(v.partnerId), v.reason));
  return (
    <div>
      <PageHeader title="Kho hàng" subtitle="Tồn kho theo thời gian thực, giá vốn bình quân gia quyền" icon={<Warehouse size={20} />}
        actions={<>
          <Button icon={<Plus size={16} />} onClick={() => nav('/kho/nhap/moi')}>Phiếu nhập kho</Button>
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => nav('/kho/xuat/moi')}>Phiếu xuất kho</Button>
        </>} />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Giá trị tồn kho" value={fmt(totalValue) + ' ₫'} tone="blue" icon={<Warehouse size={18} />} />
        <Stat label="Mặt hàng quản lý kho" value={rows.length} tone="violet" />
        <Stat label="Sắp hết hàng" value={low.length} tone={low.length ? 'red' : 'green'} icon={<AlertTriangle size={18} />} sub={low.slice(0, 2).map((r) => r.product.name).join(', ')} />
      </div>
      <Card pad={false} title={<div className="flex flex-wrap items-center gap-3">
        <Tabs value={tab} onChange={(v) => setSp({ tab: v })} items={[{ value: 'ton', label: 'Tồn kho' }, { value: 'xuat', label: 'Phiếu xuất kho' }, { value: 'nhap', label: 'Phiếu nhập kho' }]} />
        <SearchInput value={q} onChange={setQ} /></div>}
        actions={tab === 'ton' && <Button size="sm" icon={<Download size={14} />} onClick={() => downloadCsv('ton-kho.csv', [['Mã', 'Tên hàng', 'ĐVT', 'Tồn đầu', 'Nhập', 'Xuất', 'Tồn cuối', 'Giá vốn BQ', 'Giá trị tồn'], ...rows.map((r) => [r.product.code, r.product.name, r.product.unit, r.opening, r.inQty, r.outQty, r.qty, r.avgCost, r.value])])}>Xuất Excel</Button>}>
        {tab === 'ton' ? (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Mã</th><th>Tên hàng</th><th>ĐVT</th><th className="text-right">Tồn đầu</th><th className="text-right">Nhập</th><th className="text-right">Xuất</th><th className="text-right">Tồn cuối</th><th className="text-right">Giá vốn BQ</th><th className="text-right">Giá trị tồn</th></tr></thead>
              <tbody>
                {rows.filter((r) => matches(q, r.product.name, r.product.code)).map((r) => (
                  <tr key={r.product.id}>
                    <td className="font-mono text-xs text-slate-500">{r.product.code}</td>
                    <td className="font-medium">{r.product.name} {r.low && <Badge color="red">Sắp hết</Badge>}</td>
                    <td>{r.product.unit}</td>
                    <td className="text-right num">{fmtQty(r.opening)}</td>
                    <td className="text-right num text-emerald-600">{fmtQty(r.inQty)}</td>
                    <td className="text-right num text-amber-600">{fmtQty(r.outQty)}</td>
                    <td className={'text-right num font-semibold ' + (r.qty < 0 ? 'text-rose-600' : '')}>{fmtQty(r.qty)}</td>
                    <td className="text-right num">{fmt(r.avgCost)}</td>
                    <td className="text-right num">{fmt(r.value)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={8} className="text-right font-semibold">Tổng giá trị tồn kho</td><td className="text-right num font-bold">{fmt(totalValue)}</td></tr></tfoot>
            </table>
          </div>
        ) : vlist.length === 0 ? <Empty icon={<Warehouse />} title="Chưa có phiếu" /> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Số phiếu</th><th>Ngày</th><th>{tab === 'xuat' ? 'Khách hàng' : 'Nhà cung cấp'}</th><th>Lý do</th><th className="text-right">Số dòng</th><th className="text-right">Tổng SL</th></tr></thead>
              <tbody>{vlist.map((v) => (
                <tr key={v.id} className="cursor-pointer" onClick={() => nav(`/kho/${tab}/${v.id}`)}>
                  <td className="font-medium text-brand-700">{v.no}</td><td>{fmtDate(v.date)}</td><td>{name(v.partnerId)}</td><td className="max-w-md truncate text-slate-500">{v.reason}</td>
                  <td className="text-right num">{v.lines.length}</td><td className="text-right num">{fmtQty(v.lines.reduce((a, l) => a + l.qty, 0))}</td>
                </tr>))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
