import { useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { FileText, Save, Printer, ArrowRightCircle, Trash2, ArrowLeft, Copy } from 'lucide-react';
import { useStore, uid } from '../lib/store';
import type { Quote, QuoteStatus } from '../lib/types';
import { addDays, today } from '../lib/period';
import { QUOTE_STATUS } from '../lib/labels';
import LineEditor from '../components/LineEditor';
import PartnerSelect from '../components/PartnerSelect';
import { Badge, Button, Card, Field, Input, PageHeader, Select, Textarea, toast, useConfirm } from '../components/ui';

export default function QuoteEdit() {
  const { id } = useParams();
  const nav = useNavigate();
  const store = useStore();
  const existing = store.quotes.find((q) => q.id === id);
  const [q, setQ] = useState<Quote>(() => existing ?? {
    id: uid(), no: store.nextNo('BG', true), date: today(), validUntil: addDays(today(), 15), customerId: '', lines: [], note: '',
    terms: store.settings.defaultQuoteTerms, status: 'draft', createdAt: Date.now(),
  });
  const confirm = useConfirm();
  const isNew = !existing;
  const locked = q.status === 'converted';

  const save = (silent = false): Quote | undefined => {
    if (!q.customerId) { toast.error('Vui lòng chọn khách hàng'); return; }
    if (!q.lines.length) { toast.error('Báo giá chưa có hàng hoá'); return; }
    const final = isNew ? { ...q, no: store.nextNo('BG') } : q;
    store.upsert('quotes', final);
    setQ(final);
    if (!silent) toast.success('Đã lưu báo giá ' + final.no);
    if (isNew) nav('/bao-gia/' + final.id, { replace: true });
    return final;
  };
  const toOrder = () => {
    const saved = save(true);
    if (!saved) return;
    const oid = useStore.getState().quoteToOrder(saved.id);
    if (oid) { toast.success('Đã tạo đơn hàng từ báo giá'); nav('/don-hang/' + oid); }
  };
  const duplicate = () => {
    const copy: Quote = { ...q, id: uid(), no: store.nextNo('BG'), date: today(), validUntil: addDays(today(), 15), status: 'draft', orderId: undefined, lines: q.lines.map((l) => ({ ...l, id: uid() })), createdAt: Date.now() };
    store.upsert('quotes', copy);
    nav('/bao-gia/' + copy.id);
    toast.success('Đã nhân bản báo giá');
  };

  return (
    <div>
      <PageHeader title={isNew ? 'Tạo báo giá' : `Báo giá ${q.no}`} icon={<FileText size={20} />}
        subtitle={<span className="flex items-center gap-2"><Link to="/bao-gia" className="inline-flex items-center gap-1 hover:text-brand-600"><ArrowLeft size={14} />Danh sách</Link><Badge color={QUOTE_STATUS[q.status].color}>{QUOTE_STATUS[q.status].label}</Badge></span>}
        actions={<>
          {!isNew && <Button variant="danger" icon={<Trash2 size={16} />} onClick={async () => { if (await confirm.ask('Xoá báo giá này?')) { store.remove('quotes', q.id); nav('/bao-gia'); } }}>Xoá</Button>}
          {!isNew && <Button icon={<Copy size={16} />} onClick={duplicate}>Nhân bản</Button>}
          {!isNew && <Button icon={<Printer size={16} />} onClick={() => { save(true); nav('/in/bao-gia/' + q.id); }}>In / PDF</Button>}
          {!locked && <Button icon={<Save size={16} />} onClick={() => save()}>Lưu</Button>}
          {locked ? <Button variant="success" icon={<ArrowRightCircle size={16} />} onClick={() => nav('/don-hang/' + q.orderId)}>Xem đơn hàng</Button>
            : <Button variant="primary" icon={<ArrowRightCircle size={16} />} onClick={toOrder}>Chuyển thành đơn hàng</Button>}
        </>} />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Thông tin báo giá" className="xl:col-span-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <Field label="Khách hàng *" className="md:col-span-2"><PartnerSelect value={q.customerId} onChange={(v) => setQ({ ...q, customerId: v })} disabled={locked} /></Field>
            <Field label="Ngày báo giá"><Input type="date" value={q.date} onChange={(e) => setQ({ ...q, date: e.target.value })} disabled={locked} /></Field>
            <Field label="Hiệu lực đến"><Input type="date" value={q.validUntil} onChange={(e) => setQ({ ...q, validUntil: e.target.value })} disabled={locked} /></Field>
            <Field label="Trạng thái">
              <Select value={q.status} onChange={(e) => setQ({ ...q, status: e.target.value as QuoteStatus })} disabled={locked}>
                {Object.entries(QUOTE_STATUS).filter(([k]) => k !== 'converted' || locked).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>
            </Field>
            <Field label="Ghi chú / tiêu đề" className="md:col-span-3"><Input value={q.note} onChange={(e) => setQ({ ...q, note: e.target.value })} placeholder="Ví dụ: Báo giá trang bị phòng họp" disabled={locked} /></Field>
          </div>
        </Card>
        <Card title="Hàng hoá, dịch vụ" className="xl:col-span-3">
          <LineEditor lines={q.lines} onChange={(lines) => setQ({ ...q, lines })} readOnly={locked} />
        </Card>
        <Card title="Điều khoản báo giá" className="xl:col-span-3">
          <Textarea rows={4} value={q.terms} onChange={(e) => setQ({ ...q, terms: e.target.value })} disabled={locked} />
        </Card>
      </div>
      {confirm.node}
    </div>
  );
}
