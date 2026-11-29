import { ReactNode, useEffect, useState, forwardRef, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes, ButtonHTMLAttributes } from 'react';
import { X, CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import { create } from 'zustand';
import { fmt, parseNum } from '../lib/money';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
export function Button({ variant = 'secondary', size = 'md', icon, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md'; icon?: ReactNode }) {
  const v: Record<BtnVariant, string> = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm shadow-brand-600/20',
    secondary: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50',
    ghost: 'text-slate-600 hover:bg-slate-100',
    danger: 'bg-white text-rose-600 border border-rose-200 hover:bg-rose-50',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm',
  };
  return (
    <button {...rest} className={cx('inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap', size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm', v[variant], className)}>
      {icon}
      {children}
    </button>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} {...p} className={cx('inp', className)} />;
});
export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx('inp pr-8', className)}>{children}</select>;
}
export function Textarea({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cx('inp', className)} />;
}

/** Ô nhập số có định dạng phân cách hàng nghìn kiểu Việt Nam */
export function NumberInput({ value, onChange, className, decimals = 0, cell, ...rest }: { value: number; onChange: (n: number) => void; className?: string; decimals?: number; cell?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const format = (n: number) => (decimals ? new Intl.NumberFormat('vi-VN', { maximumFractionDigits: decimals }).format(n || 0) : fmt(n));
  const [text, setText] = useState(format(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setText(format(value)); }, [value, focus]); // eslint-disable-line
  return (
    <input
      {...rest}
      inputMode="decimal"
      className={cx(cell ? 'inp-cell' : 'inp', 'text-right num', className)}
      value={text}
      onFocus={(e) => { setFocus(true); setTimeout(() => e.target.select(), 0); }}
      onBlur={() => { setFocus(false); setText(format(value)); }}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^0-9.,-]/g, '');
        setText(raw);
        let n = parseNum(raw);
        if (!decimals) n = Math.round(n);
        else n = Math.round(n * 10 ** decimals) / 10 ** decimals;
        onChange(n);
      }}
    />
  );
}

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}

export function Card({ children, className, title, actions, pad = true }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode; pad?: boolean }) {
  return (
    <div className={cx('rounded-xl border border-slate-200 bg-white shadow-card', className)}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div className="font-semibold text-slate-800">{title}</div>
          <div className="flex items-center gap-2">{actions}</div>
        </div>
      )}
      <div className={pad ? 'p-4' : ''}>{children}</div>
    </div>
  );
}

const badgeColors = {
  gray: 'bg-slate-100 text-slate-700 ring-slate-200',
  blue: 'bg-brand-50 text-brand-700 ring-brand-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200',
  red: 'bg-rose-50 text-rose-700 ring-rose-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
};
export type BadgeColor = keyof typeof badgeColors;
export function Badge({ color = 'gray', children }: { color?: BadgeColor; children: ReactNode }) {
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap', badgeColors[color])}>{children}</span>;
}

export function PageHeader({ title, subtitle, actions, icon }: { title: string; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-center gap-3">
        {icon && <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-600 text-white shadow-lg shadow-brand-600/25">{icon}</div>}
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">{title}</h1>
          {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (open) window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-sm sm:items-center" onMouseDown={onClose}>
      <div className={cx('w-full rounded-2xl bg-white shadow-2xl', wide ? 'max-w-3xl' : 'max-w-lg')} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h3 className="text-base font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><X size={18} /></button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon && <div className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-slate-100 text-slate-400">{icon}</div>}
      <div className="font-medium text-slate-700">{title}</div>
      {text && <div className="mt-1 max-w-sm text-sm text-slate-500">{text}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Stat({ label, value, sub, icon, tone = 'blue' }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: 'blue' | 'green' | 'amber' | 'violet' | 'red' }) {
  const tones = { blue: 'bg-brand-50 text-brand-600', green: 'bg-emerald-50 text-emerald-600', amber: 'bg-amber-50 text-amber-600', violet: 'bg-violet-50 text-violet-600', red: 'bg-rose-50 text-rose-600' };
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
          <div className="mt-1.5 truncate text-xl font-bold text-slate-900 num">{value}</div>
          {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
        </div>
        {icon && <div className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-lg', tones[tone])}>{icon}</div>}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[] }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-1">
      {items.map((it) => (
        <button key={it.value} onClick={() => onChange(it.value)} className={cx('rounded-md px-3 py-1.5 text-sm font-medium transition', value === it.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700')}>
          {it.label}
        </button>
      ))}
    </div>
  );
}

// ---- Toast
type Toast = { id: number; type: 'success' | 'error' | 'info'; text: string };
const useToasts = create<{ list: Toast[]; push: (t: Omit<Toast, 'id'>) => void; drop: (id: number) => void }>((set) => ({
  list: [],
  push: (t) => {
    const id = Date.now() + Math.random();
    set((s) => ({ list: [...s.list, { ...t, id }] }));
    setTimeout(() => set((s) => ({ list: s.list.filter((x) => x.id !== id) })), 3500);
  },
  drop: (id) => set((s) => ({ list: s.list.filter((x) => x.id !== id) })),
}));
export const toast = {
  success: (text: string) => useToasts.getState().push({ type: 'success', text }),
  error: (text: string) => useToasts.getState().push({ type: 'error', text }),
  info: (text: string) => useToasts.getState().push({ type: 'info', text }),
};
export function Toaster() {
  const { list, drop } = useToasts();
  return (
    <div className="no-print fixed bottom-4 right-4 z-[60] flex flex-col gap-2">
      {list.map((t) => (
        <div key={t.id} onClick={() => drop(t.id)} className="flex max-w-sm cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-xl">
          {t.type === 'success' ? <CheckCircle2 size={18} className="text-emerald-500" /> : t.type === 'error' ? <AlertTriangle size={18} className="text-rose-500" /> : <Info size={18} className="text-brand-500" />}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}

export function useConfirm() {
  const [state, setState] = useState<{ text: string; resolve: (b: boolean) => void } | null>(null);
  const ask = (text: string) => new Promise<boolean>((resolve) => setState({ text, resolve }));
  const node = (
    <Modal open={!!state} onClose={() => { state?.resolve(false); setState(null); }} title="Xác nhận"
      footer={<>
        <Button onClick={() => { state?.resolve(false); setState(null); }}>Huỷ</Button>
        <Button variant="primary" onClick={() => { state?.resolve(true); setState(null); }}>Đồng ý</Button>
      </>}>
      <p className="text-sm text-slate-600">{state?.text}</p>
    </Modal>
  );
  return { ask, node };
}

export function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (s: string) => void; placeholder?: string }) {
  return <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder ?? 'Tìm kiếm...'} className="w-64 max-w-full" />;
}

export const norm = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
export const matches = (q: string, ...fields: (string | undefined)[]) => !q || fields.some((f) => norm(f ?? '').includes(norm(q)));
