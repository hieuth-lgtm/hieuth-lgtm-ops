import { create } from 'zustand';

export type Role = 'admin' | 'staff' | 'viewer';
export interface User { id: number; username: string; fullName: string; role: Role; active: boolean }

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

interface AuthState { user: User | null; checked: boolean; set: (u: User | null) => void }
export const useAuth = create<AuthState>((set) => ({ user: null, checked: false, set: (user) => set({ user, checked: true }) }));

export const roleLabel: Record<Role, string> = { admin: 'Quản trị', staff: 'Nhân viên', viewer: 'Chỉ xem' };

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  let res: Response;
  try {
    res = await fetch('/api' + path, {
      credentials: 'same-origin',
      ...rest,
      headers: json !== undefined ? { 'Content-Type': 'application/json', ...(rest.headers ?? {}) } : rest.headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError(0, 'Không kết nối được máy chủ');
  }
  const body = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login') useAuth.getState().set(null);
    throw new ApiError(res.status, body?.error ?? `Lỗi máy chủ (${res.status})`);
  }
  return body as T;
}

export const can = (u: User | null, min: Role) => !!u && ({ viewer: 1, staff: 2, admin: 3 }[u.role] >= { viewer: 1, staff: 2, admin: 3 }[min]);

export async function uploadFile(file: File): Promise<string> {
  const fd = new FormData();
  fd.append('file', file);
  const r = await api<{ key: string }>('/files', { method: 'POST', body: fd });
  return r.key;
}
export const fileUrl = (key: string) => '/api/files/' + key;
