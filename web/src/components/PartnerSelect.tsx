import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { useStore, uid } from '../lib/store';
import type { Partner } from '../lib/types';
import { Button, Modal, Select, toast } from './ui';
import { PartnerForm, isValidTaxCode } from '../pages/Partners';

export default function PartnerSelect({ value, onChange, kind = 'customer', disabled }: { value: string; onChange: (id: string) => void; kind?: 'customer' | 'supplier'; disabled?: boolean }) {
  const partners = useStore((s) => s.partners);
  const upsert = useStore((s) => s.upsert);
  const [nw, setNw] = useState<Partner | null>(null);
  const list = partners.filter((p) => p.type === kind || p.type === 'both');
  return (
    <div className="flex gap-2">
      <Select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        <option value="">— Chọn {kind === 'customer' ? 'khách hàng' : 'nhà cung cấp'} —</option>
        {list.map((p) => <option key={p.id} value={p.id}>{p.name}{p.taxCode ? ` · ${p.taxCode}` : ''}</option>)}
      </Select>
      {!disabled && <Button icon={<UserPlus size={16} />} title="Thêm mới" onClick={() => setNw({ id: uid(), type: kind, code: '', name: '', taxCode: '', address: '', phone: '', email: '', contact: '' })} />}
      <Modal open={!!nw} onClose={() => setNw(null)} title="Thêm đối tác mới" wide
        footer={<><Button onClick={() => setNw(null)}>Huỷ</Button><Button variant="primary" onClick={() => {
          if (!nw?.name.trim()) return toast.error('Vui lòng nhập tên');
          if (!isValidTaxCode(nw.taxCode)) return toast.error('MST không hợp lệ');
          const prefix = nw.type === 'supplier' ? 'NCC' : 'KH';
          upsert('partners', { ...nw, code: nw.code || prefix + String(partners.length + 1).padStart(3, '0') });
          onChange(nw.id); setNw(null);
        }}>Lưu</Button></>}>
        {nw && <PartnerForm value={nw} onChange={setNw} />}
      </Modal>
    </div>
  );
}
