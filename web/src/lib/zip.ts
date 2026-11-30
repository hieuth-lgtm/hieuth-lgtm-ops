/**
 * Đọc file .zip ngay trên trình duyệt (không cần thư viện) để lấy các file XML hoá đơn.
 * Hỗ trợ kiểu nén "stored" (0) và "deflate" (8) – đủ cho file zip tải từ cổng hoá đơn điện tử.
 */
export interface ZipEntry { name: string; data: Uint8Array }

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const buf = await new Response(new Response(data).body!.pipeThrough(ds)).arrayBuffer();
  return new Uint8Array(buf);
}

export async function readZip(input: ArrayBuffer, filter: (name: string) => boolean = () => true): Promise<ZipEntry[]> {
  const bytes = new Uint8Array(input);
  const dv = new DataView(input);
  // Tìm End Of Central Directory (chữ ký 0x06054b50) từ cuối file
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('File không phải ZIP hợp lệ');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out: ZipEntry[] = [];
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP bị hỏng (central directory)');
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/') || !filter(name)) continue;
    if (flags & 1) throw new Error(`${name}: file ZIP có mật khẩu, chưa hỗ trợ`);
    const lName = dv.getUint16(local + 26, true), lExtra = dv.getUint16(local + 28, true);
    const start = local + 30 + lName + lExtra;
    const raw = bytes.subarray(start, start + csize);
    if (method === 0) out.push({ name, data: raw.slice() });
    else if (method === 8) out.push({ name, data: await inflateRaw(raw) });
    else throw new Error(`${name}: kiểu nén ${method} chưa hỗ trợ`);
  }
  return out;
}

/** Bung các file người dùng chọn: XML giữ nguyên, ZIP thì lấy các file .xml bên trong. */
export async function expandInvoiceFiles(files: File[]): Promise<{ files: File[]; errors: string[] }> {
  const res: File[] = []; const errors: string[] = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name) || f.type.includes('zip')) {
      try {
        const entries = await readZip(await f.arrayBuffer(), (n) => /\.xml$/i.test(n) && !n.split('/').pop()!.startsWith('.'));
        if (!entries.length) errors.push(`${f.name}: không có file XML hoá đơn bên trong`);
        entries.forEach((e) => res.push(new File([e.data], `${f.name.replace(/\.zip$/i, '')}/${e.name.split('/').pop()}`, { type: 'text/xml' })));
      } catch (e) { errors.push(`${f.name}: ${(e as Error).message}`); }
    } else res.push(f);
  }
  return { files: res, errors };
}
