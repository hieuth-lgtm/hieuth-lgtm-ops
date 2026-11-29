/**
 * Đồng bộ kho dữ liệu (zustand) với máy chủ Go.
 * - Tải toàn bộ khi đăng nhập, sau đó kéo thay đổi mỗi 15 giây và khi quay lại tab.
 * - Mọi thay đổi cục bộ được so sánh theo tham chiếu và đẩy lên /api/sync theo lô.
 */
import { create } from 'zustand';
import { bulk, emptyData, defaultSettings, useStore, type Data } from './store';
import { api, ApiError } from './api';
import { toast } from '../components/ui';

const COLLS = ['products', 'partners', 'quotes', 'orders', 'vouchers', 'invoices'] as const;
type Coll = (typeof COLLS)[number];
const KV = ['settings', 'taxInputs', 'counters'] as const;
type Snap = Pick<Data, Coll | (typeof KV)[number]>;
type Op = { op: 'put' | 'del'; collection: Coll; id: string; data?: unknown };

interface SyncState { status: 'idle' | 'saving' | 'error' | 'offline'; pending: number; lastSaved?: number }
export const useSync = create<SyncState>(() => ({ status: 'idle', pending: 0 }));

let rev = 0;
let applying = false;
let prev: Snap | null = null;
let queue = new Map<string, Op>();
let kvQueue: Partial<Record<(typeof KV)[number], unknown>> = {};
let bulkData: Snap | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let flushing: Promise<void> | null = null;
let poller: ReturnType<typeof setInterval> | undefined;
let unsub: (() => void) | undefined;
let waiters: (() => void)[] = [];

const snap = (s: Data): Snap => ({
  products: s.products, partners: s.partners, quotes: s.quotes, orders: s.orders, vouchers: s.vouchers, invoices: s.invoices,
  settings: s.settings, taxInputs: s.taxInputs, counters: s.counters,
});
const pendingCount = () => queue.size + Object.keys(kvQueue).length + (bulkData ? 1 : 0);

function applyRemote(fn: (s: Data) => Partial<Data>) {
  applying = true;
  try { useStore.setState(fn(useStore.getState())); } finally { applying = false; }
  prev = snap(useStore.getState());
}

function diff(a: Snap, b: Snap) {
  for (const c of COLLS) {
    if (a[c] === b[c]) continue;
    const before = new Map((a[c] as { id: string }[]).map((x) => [x.id, x]));
    for (const it of b[c] as { id: string }[]) {
      if (before.get(it.id) !== it) queue.set(c + '/' + it.id, { op: 'put', collection: c, id: it.id, data: it });
      before.delete(it.id);
    }
    for (const id of before.keys()) queue.set(c + '/' + id, { op: 'del', collection: c, id });
  }
  for (const k of KV) if (a[k] !== b[k]) kvQueue[k] = b[k];
}

function schedule(ms = 400) {
  useSync.setState({ pending: pendingCount() });
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), ms);
}

async function flush(): Promise<void> {
  if (flushing) { await flushing; if (pendingCount()) return flush(); return; }
  if (!pendingCount()) { waiters.splice(0).forEach((w) => w()); return; }
  flushing = (async () => {
    useSync.setState({ status: 'saving' });
    try {
      if (bulkData) {
        const d = bulkData; bulkData = null;
        await api('/import', { method: 'POST', json: d });
      }
      const ops = [...queue.values()]; const kv = kvQueue;
      queue = new Map(); kvQueue = {};
      if (ops.length || Object.keys(kv).length) {
        try {
          await api('/sync', { method: 'POST', json: { ops, kv } });
        } catch (e) {
          // trả lại hàng đợi, trừ khi đã có thay đổi mới hơn cho cùng bản ghi
          for (const o of ops) if (!queue.has(o.collection + '/' + o.id)) queue.set(o.collection + '/' + o.id, o);
          kvQueue = { ...kv, ...kvQueue };
          throw e;
        }
      }
      useSync.setState({ status: 'idle', pending: pendingCount(), lastSaved: Date.now() });
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 403 || err.status === 400) {
        // không có quyền / dữ liệu bị từ chối: bỏ thay đổi, tải lại từ máy chủ
        queue = new Map(); kvQueue = {}; bulkData = null;
        toast.error(err.message + '. Đã khôi phục dữ liệu từ máy chủ.');
        useSync.setState({ status: 'idle', pending: 0 });
        await loadAll();
      } else {
        useSync.setState({ status: err.status === 0 ? 'offline' : 'error', pending: pendingCount() });
        clearTimeout(timer);
        timer = setTimeout(() => void flush(), 5000);
      }
    }
  })();
  try { await flushing; } finally { flushing = null; }
  if (!pendingCount()) waiters.splice(0).forEach((w) => w());
}

/** Chờ tới khi mọi thay đổi đã lưu lên máy chủ (dùng trước khi tải lại trang). */
export function whenSynced(): Promise<void> {
  if (!unsub || !pendingCount()) return Promise.resolve();
  return new Promise((r) => { waiters.push(r); void flush(); });
}

interface Changes { rev: number; docs: { collection: Coll; id: string; data?: { id: string }; deleted?: boolean }[]; kv: Record<string, unknown> }

async function loadAll() {
  const ch = await api<Changes>('/changes?since=0');
  const d: Data = { ...emptyData, products: [], partners: [], quotes: [], orders: [], vouchers: [], invoices: [] };
  for (const doc of ch.docs) if (doc.data) (d[doc.collection] as unknown[]).unshift(doc.data);
  const st = (ch.kv.settings ?? {}) as Partial<Data['settings']>;
  d.settings = { ...defaultSettings, ...st, company: { ...defaultSettings.company, ...(st.company ?? {}) } };
  d.taxInputs = (ch.kv.taxInputs ?? {}) as Data['taxInputs'];
  d.counters = (ch.kv.counters ?? {}) as Data['counters'];
  rev = ch.rev;
  applyRemote(() => d);
}

async function pull() {
  if (flushing || pendingCount() || document.hidden) return;
  try {
    const ch = await api<Changes>('/changes?since=' + rev);
    if (pendingCount() || flushing) return; // có sửa đổi mới trong lúc chờ: để lần sau
    rev = ch.rev;
    if (!ch.docs.length && !Object.keys(ch.kv).length) return;
    applyRemote((s) => {
      const out: Partial<Data> = {};
      for (const doc of ch.docs) {
        const list = ((out[doc.collection] as { id: string }[] | undefined) ?? (s[doc.collection] as { id: string }[]));
        const i = list.findIndex((x) => x.id === doc.id);
        let next = list;
        if (doc.deleted || !doc.data) next = i >= 0 ? list.filter((x) => x.id !== doc.id) : list;
        else if (i >= 0) next = list.map((x, j) => (j === i ? doc.data! : x));
        else next = [doc.data, ...list];
        (out as Record<string, unknown>)[doc.collection] = next;
      }
      if (ch.kv.settings) {
        const st = ch.kv.settings as Partial<Data['settings']>;
        out.settings = { ...defaultSettings, ...st, company: { ...defaultSettings.company, ...(st.company ?? {}) } };
      }
      if (ch.kv.taxInputs) out.taxInputs = ch.kv.taxInputs as Data['taxInputs'];
      if (ch.kv.counters) {
        const merged = { ...s.counters };
        for (const [k, v] of Object.entries(ch.kv.counters as Record<string, number>)) merged[k] = Math.max(merged[k] ?? 0, v);
        out.counters = merged;
      }
      return out;
    });
    useSync.setState({ status: 'idle' });
  } catch (e) {
    if ((e as ApiError).status === 0) useSync.setState({ status: 'offline' });
  }
}

export async function startSync() {
  stopSync();
  await loadAll();
  unsub = useStore.subscribe((s) => {
    if (applying || !prev) return;
    const next = snap(s);
    if (bulk.pending) {
      bulk.pending = false;
      bulkData = next; queue = new Map(); kvQueue = {};
    } else diff(prev, next);
    prev = next;
    if (pendingCount()) schedule();
  });
  poller = setInterval(() => void pull(), 15000);
  window.addEventListener('focus', onFocus);
  window.addEventListener('beforeunload', onUnload);
}

const onFocus = () => void pull();
const onUnload = (e: BeforeUnloadEvent) => { if (pendingCount()) { e.preventDefault(); e.returnValue = ''; } };

export function stopSync() {
  unsub?.(); unsub = undefined;
  clearInterval(poller); clearTimeout(timer);
  window.removeEventListener('focus', onFocus);
  window.removeEventListener('beforeunload', onUnload);
  queue = new Map(); kvQueue = {}; bulkData = null; prev = null; rev = 0;
  applying = true; useStore.setState({ ...emptyData }); applying = false;
}
