import { useEffect, useState, type ReactNode } from 'react';
import { Loader2, LogIn } from 'lucide-react';
import { SERVER_MODE } from '../lib/store';
import { api, useAuth, type User } from '../lib/api';
import { startSync, stopSync } from '../lib/sync';
import { Button, Field, Input } from './ui';

export default function AuthGate({ children }: { children: ReactNode }) {
  const { user, checked, set } = useAuth();
  const [ready, setReady] = useState(false);
  const [loadErr, setLoadErr] = useState('');

  useEffect(() => {
    if (!SERVER_MODE) return;
    api<User>('/auth/me').then(set).catch(() => set(null));
  }, [set]);

  useEffect(() => {
    if (!SERVER_MODE) return;
    if (!user) { setReady(false); stopSync(); return; }
    setLoadErr('');
    startSync().then(() => setReady(true)).catch((e) => setLoadErr((e as Error).message));
  }, [user?.id]); // eslint-disable-line

  if (!SERVER_MODE) return <>{children}</>;
  if (!checked) return <Splash text="Đang kết nối máy chủ…" />;
  if (!user) return <Login />;
  if (loadErr) return <Splash text={loadErr} action={<Button onClick={() => location.reload()}>Thử lại</Button>} />;
  if (!ready) return <Splash text="Đang tải dữ liệu…" />;
  return <>{children}</>;
}

function Splash({ text, action }: { text: string; action?: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-slate-50">
      <div className="flex flex-col items-center gap-3 text-sm text-slate-600">
        {!action && <Loader2 className="animate-spin text-brand-500" />}
        <div>{text}</div>
        {action}
      </div>
    </div>
  );
}

function Login() {
  const set = useAuth((s) => s.set);
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { set(await api<User>('/auth/login', { method: 'POST', json: { username: u, password: p } })); }
    catch (e2) { setErr((e2 as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-50 via-white to-violet-50 px-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 shadow-xl">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <img src="/logo-full.png" alt="An Thịnh" className="h-28 w-auto object-contain" />
          <div><div className="text-lg font-bold text-slate-900">Sổ Bán Hàng</div><div className="text-xs text-slate-500">Đăng nhập để tiếp tục</div></div>
        </div>
        <div className="grid gap-3">
          <Field label="Tên đăng nhập"><Input autoFocus autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} /></Field>
          <Field label="Mật khẩu"><Input type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} /></Field>
          {err && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</div>}
          <Button variant="primary" type="submit" disabled={busy || !u || !p} icon={busy ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />}>Đăng nhập</Button>
        </div>
      </form>
    </div>
  );
}
