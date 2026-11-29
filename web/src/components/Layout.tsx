import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { LayoutDashboard, Package, Users, FileText, ShoppingCart, Warehouse, FileInput, FileOutput, Landmark, Settings, Menu, X, UserCog, LogOut, Cloud, CloudOff, Loader2 } from 'lucide-react';
import { useStore, SERVER_MODE } from '../lib/store';
import { api, roleLabel, useAuth } from '../lib/api';
import { useSync, whenSynced } from '../lib/sync';
import { buildSeed } from '../lib/seed';
import { Button, cx, toast } from './ui';

const groups = [
  { title: 'Tổng quan', items: [{ to: '/', label: 'Bảng điều khiển', icon: LayoutDashboard, end: true }] },
  {
    title: 'Bán hàng',
    items: [
      { to: '/bao-gia', label: 'Báo giá', icon: FileText },
      { to: '/don-hang', label: 'Đơn hàng', icon: ShoppingCart },
      { to: '/kho', label: 'Kho & phiếu xuất nhập', icon: Warehouse },
      { to: '/san-pham', label: 'Hàng hoá, dịch vụ', icon: Package },
      { to: '/doi-tac', label: 'Khách hàng, NCC', icon: Users },
    ],
  },
  {
    title: 'Hoá đơn & thuế',
    items: [
      { to: '/hoa-don/ban-ra', label: 'Hoá đơn bán ra', icon: FileOutput },
      { to: '/hoa-don/mua-vao', label: 'Hoá đơn mua vào', icon: FileInput },
      { to: '/thue', label: 'Báo cáo thuế GTGT', icon: Landmark },
    ],
  },
  { title: 'Hệ thống', items: [{ to: '/cai-dat', label: 'Cài đặt', icon: Settings }, ...(SERVER_MODE ? [{ to: '/nguoi-dung', label: 'Người dùng', icon: UserCog }] : [])] },
];

export default function Layout() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const company = useStore((s) => s.settings.company);
  const empty = useStore((s) => s.products.length === 0 && s.invoices.length === 0 && s.partners.length === 0);
  const replaceAll = useStore((s) => s.replaceAll);
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    // Bản xem thử: tự nạp dữ liệu mẫu lần đầu mở
    if (import.meta.env.VITE_DEMO && !SERVER_MODE && empty) replaceAll(buildSeed());
  }, []); // eslint-disable-line

  return (
    <div className="flex min-h-full">
      <aside className={cx('no-print fixed inset-y-0 left-0 z-40 w-64 transform border-r border-slate-200 bg-white transition-transform lg:translate-x-0', open ? 'translate-x-0' : '-translate-x-full')}>
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-100 px-5">
          <img src="/logo-mark.png" alt="An Thịnh" className="h-10 w-10 object-contain" />
          <div className="leading-tight">
            <div className="font-bold text-slate-900">Sổ Bán Hàng</div>
            <div className="text-[11px] text-slate-500">Bán hàng · Hoá đơn · Thuế</div>
          </div>
          <button className="ml-auto lg:hidden" onClick={() => setOpen(false)}><X size={18} /></button>
        </div>
        <nav className="h-[calc(100%-4rem)] overflow-y-auto px-3 py-4">
          {groups.map((g) => (
            <div key={g.title} className="mb-5">
              <div className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{g.title}</div>
              {g.items.map((it) => (
                <NavLink key={it.to} to={it.to} end={'end' in it ? it.end : false}
                  className={({ isActive }) => cx('mb-0.5 flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition', isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900')}>
                  <it.icon size={17} />
                  {it.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      {open && <div className="no-print fixed inset-0 z-30 bg-slate-900/30 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/80 px-4 backdrop-blur lg:px-8">
          <button className="rounded-lg p-1.5 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)}><Menu size={20} /></button>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-slate-800">{company.name}</div>
            <div className="text-xs text-slate-500">MST: {company.taxCode || '— chưa cài đặt —'}</div>
          </div>
          {SERVER_MODE && <UserBar />}
        </header>
        {empty && !SERVER_MODE && (
          <div className="no-print mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-gradient-to-r from-brand-50 to-violet-50 px-4 py-3 lg:mx-8">
            <div className="text-sm text-slate-700"><b>Chào mừng bạn!</b> Dữ liệu đang trống. Nạp dữ liệu mẫu để xem thử đầy đủ tính năng, hoặc vào Cài đặt để nhập thông tin công ty.</div>
            <Button variant="primary" onClick={() => { replaceAll(buildSeed()); toast.success('Đã nạp dữ liệu mẫu'); }}>Nạp dữ liệu mẫu</Button>
          </div>
        )}
        <main className="flex-1 px-4 py-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function UserBar() {
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.set);
  const { status, pending } = useSync();
  const logout = async () => {
    await whenSynced();
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    setUser(null);
  };
  const badge =
    status === 'offline' ? <span className="flex items-center gap-1 text-rose-600"><CloudOff size={15} /> Mất kết nối{pending ? ` · ${pending} thay đổi chờ lưu` : ''}</span>
    : status === 'error' ? <span className="flex items-center gap-1 text-amber-600"><CloudOff size={15} /> Lỗi lưu, đang thử lại</span>
    : status === 'saving' || pending ? <span className="flex items-center gap-1 text-slate-500"><Loader2 size={15} className="animate-spin" /> Đang lưu…</span>
    : <span className="flex items-center gap-1 text-emerald-600"><Cloud size={15} /> Đã lưu</span>;
  return (
    <div className="ml-auto flex items-center gap-4 text-xs">
      <span className="hidden sm:flex">{badge}</span>
      <div className="text-right leading-tight">
        <div className="font-semibold text-slate-800">{user?.fullName || user?.username}</div>
        <div className="text-slate-500">{user && roleLabel[user.role]}</div>
      </div>
      <button title="Đăng xuất" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900" onClick={logout}><LogOut size={18} /></button>
    </div>
  );
}
