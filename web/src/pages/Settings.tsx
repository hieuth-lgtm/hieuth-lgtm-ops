import { useRef, useState } from 'react';
import { Settings as Cog, Save, Download, Upload, Database, Trash2 } from 'lucide-react';
import { useStore, getData, SERVER_MODE } from '../lib/store';
import { buildSeed } from '../lib/seed';
import { downloadBlob } from '../lib/csv';
import type { Company } from '../lib/types';
import { Button, Card, Field, Input, NumberInput, PageHeader, Select, Textarea, toast, useConfirm } from '../components/ui';
import { isValidTaxCode } from './Partners';
import { today } from '../lib/period';
import { whenSynced } from '../lib/sync';

export default function SettingsPage() {
  const { settings, setSettings, replaceAll, reset } = useStore();
  const [c, setC] = useState<Company>(settings.company);
  const [opening, setOpening] = useState(settings.openingVatCredit);
  const [first, setFirst] = useState(settings.firstPeriod);
  const [terms, setTerms] = useState(settings.defaultQuoteTerms);
  const fileRef = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();
  const y = Number(today().slice(0, 4));
  const f = (k: keyof Company) => ({ value: c[k] ?? '', onChange: (e: React.ChangeEvent<HTMLInputElement>) => setC({ ...c, [k]: e.target.value }) });

  const save = () => {
    if (!isValidTaxCode(c.taxCode)) return toast.error('Mã số thuế công ty không hợp lệ');
    setSettings({ company: c, openingVatCredit: opening, firstPeriod: first, defaultQuoteTerms: terms });
    toast.success('Đã lưu cài đặt');
  };
  const restore = async (file?: File) => {
    if (!file) return;
    try {
      const d = JSON.parse(await file.text());
      if (!d.settings || !Array.isArray(d.invoices)) throw new Error('File sao lưu không hợp lệ');
      if (!(await confirm.ask('Khôi phục sẽ ghi đè toàn bộ dữ liệu hiện tại. Tiếp tục?'))) return;
      replaceAll(d); toast.success('Đã khôi phục dữ liệu'); void whenSynced().then(() => location.reload());
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div>
      <PageHeader title="Cài đặt" subtitle="Thông tin doanh nghiệp, thuế và dữ liệu" icon={<Cog size={20} />} actions={<Button variant="primary" icon={<Save size={16} />} onClick={save}>Lưu cài đặt</Button>} />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Thông tin doanh nghiệp" className="xl:col-span-2">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label="Tên doanh nghiệp" className="md:col-span-2"><Input {...f('name')} /></Field>
            <Field label="Mã số thuế"><Input {...f('taxCode')} /></Field>
            <Field label="Cơ quan thuế quản lý"><Input {...f('taxOffice')} /></Field>
            <Field label="Địa chỉ" className="md:col-span-2"><Input {...f('address')} /></Field>
            <Field label="Điện thoại"><Input {...f('phone')} /></Field>
            <Field label="Email"><Input {...f('email')} /></Field>
            <Field label="Số tài khoản"><Input {...f('bankAccount')} /></Field>
            <Field label="Ngân hàng"><Input {...f('bankName')} /></Field>
            <Field label="Giám đốc"><Input {...f('director')} /></Field>
            <Field label="Kế toán trưởng"><Input {...f('accountant')} /></Field>
            <Field label="Thủ kho"><Input {...f('storekeeper')} /></Field>
          </div>
        </Card>
        <div className="grid content-start gap-4">
          <Card title="Hoá đơn & thuế">
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Ký hiệu mẫu số"><Input {...f('invoiceForm')} /></Field>
                <Field label="Ký hiệu hoá đơn" hint="VD: C26TAA"><Input {...f('invoiceSeries')} /></Field>
              </div>
              <Field label="Kỳ bắt đầu sử dụng phần mềm">
                <Select value={first} onChange={(e) => setFirst(e.target.value)}>
                  {[y - 1, y].flatMap((yy) => [1, 2, 3, 4].map((q) => <option key={`${yy}-Q${q}`} value={`${yy}-Q${q}`}>Quý {q}/{yy}</option>))}
                </Select>
              </Field>
              <Field label="Thuế GTGT còn được khấu trừ đầu kỳ [22]" hint="Lấy từ chỉ tiêu [43] tờ khai kỳ liền trước kỳ bắt đầu"><NumberInput value={opening} onChange={setOpening} /></Field>
            </div>
          </Card>
          <Card title="Điều khoản báo giá mặc định"><Textarea rows={5} value={terms} onChange={(e) => setTerms(e.target.value)} /></Card>
          <Card title="Dữ liệu">
            <p className="mb-3 text-xs text-slate-500">Dữ liệu được lưu trong trình duyệt của máy này. Hãy sao lưu định kỳ.</p>
            <div className="grid gap-2">
              <Button icon={<Download size={16} />} onClick={() => downloadBlob(`sao-luu-sobanhang-${today()}.json`, new Blob([JSON.stringify(getData(), null, 2)], { type: 'application/json' }))}>Sao lưu dữ liệu (JSON)</Button>
              <input ref={fileRef} type="file" accept=".json" hidden onChange={(e) => restore(e.target.files?.[0])} />
              <Button icon={<Upload size={16} />} onClick={() => fileRef.current?.click()}>Khôi phục từ file</Button>
              {!SERVER_MODE && <Button icon={<Database size={16} />} onClick={async () => { if (await confirm.ask('Nạp dữ liệu mẫu sẽ ghi đè dữ liệu hiện tại. Tiếp tục?')) { replaceAll(buildSeed()); toast.success('Đã nạp dữ liệu mẫu'); void whenSynced().then(() => location.reload()); } }}>Nạp dữ liệu mẫu</Button>}
              <Button variant="danger" icon={<Trash2 size={16} />} onClick={async () => { if (await confirm.ask('Xoá TOÀN BỘ dữ liệu? Không thể hoàn tác.')) { reset(); toast.success('Đã xoá dữ liệu'); void whenSynced().then(() => location.reload()); } }}>Xoá toàn bộ dữ liệu</Button>
            </div>
          </Card>
        </div>
      </div>
      {confirm.node}
    </div>
  );
}
