// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { readZip, expandInvoiceFiles } from './zip';
import { parseInvoiceXml } from './xml';

const ZIP_B64 = 'UEsDBBQAAAAIAJM7fl03CzgVVAEAAPUCAAALAAAAaW52b2ljZS54bWyFUjtuwzAMvYqXjoEkp3VsgBCQ2EANxPZQE93dIIizyBnsU/QSWXqGAumYk/gmpX5OmjaoFpKP4uOjKMizTknICmsR03ZQOwnrvKwNJIBNPqHGpmGEy6VOWNhmF8DctapoDjLkYTQTYsaJwQCQI2LXKIklS9fAfAhs6lpljmClcdwqWbXnY7ChZLAZTx+HgLpqGMoaJRdC8GTOFxyYjqmPqavKobHVSxVgO369q/a6bC6SKBJhlExlpiCraZzXgXRaQ6KaXs9vHUCLv3RvXU+gu1UXQ0fS6ZrzIHveN1JwMY/jmFqYELDFPQm4wA4ArAcijx8IMR69yx8qHm9V5OcjvUk/nj7V7l8x/EYFv7T33dg0vVsK0noKJ8nbX1rvT4XtsJWx0EfvV0fAPA+7JscdpiZ/xeIhnfzJ5GKTwFXdUVXyxOnYnIF0Q/ux/H9i/n8zY74BUEsDBBQAAAAIAJM7fl2DFtyMAwAAAAEAAAAKAAAAZGV0YWlscy5qc6sAAFBLAwQUAAAACACTO35da7X1WgQAAAACAAAADgAAAHNpZ24tY2hlY2suanBn+38DAFBLAQIUAxQAAAAIAJM7fl03CzgVVAEAAPUCAAALAAAAAAAAAAAAAACAAQAAAABpbnZvaWNlLnhtbFBLAQIUAxQAAAAIAJM7fl2DFtyMAwAAAAEAAAAKAAAAAAAAAAAAAACAAX0BAABkZXRhaWxzLmpzUEsBAhQDFAAAAAgAkzt+XWu19VoEAAAAAgAAAA4AAAAAAAAAAAAAAIABqAEAAHNpZ24tY2hlY2suanBnUEsFBgAAAAADAAMArQAAANgBAAAAAA==';
// jsdom chưa có Blob.arrayBuffer (trình duyệt thật thì có)
if (!Blob.prototype.arrayBuffer) {
  Blob.prototype.arrayBuffer = function (this: Blob) {
    return new Promise<ArrayBuffer>((ok) => { const r = new FileReader(); r.onload = () => ok(r.result as ArrayBuffer); r.readAsArrayBuffer(this); });
  };
}
const zipBytes = () => Uint8Array.from(atob(ZIP_B64), (c) => c.charCodeAt(0));

describe('Nhập ZIP hoá đơn', () => {
  it('lấy đúng file XML trong zip tải từ cổng hoá đơn', async () => {
    const entries = await readZip(zipBytes().buffer, (n) => n.endsWith('.xml'));
    expect(entries.map((e) => e.name)).toEqual(['invoice.xml']);
    const { invoice } = parseInvoiceXml(new TextDecoder().decode(entries[0].data), '0319661269');
    expect(invoice.direction).toBe('in');
    expect(invoice.number).toBe('7');
    expect(invoice.totalBase).toBe(10138889);
    expect(invoice.totalVat).toBe(811111);
    expect(invoice.total).toBe(10950000);
    expect(invoice.lines).toHaveLength(1); // dòng ghi chú hàng tặng (TChat 4) bỏ qua
  });
  it('bung zip lẫn xml, báo lỗi file hỏng', async () => {
    const { files, errors } = await expandInvoiceFiles([
      new File([zipBytes()], 'invoice (3).zip', { type: 'application/zip' }),
      new File(['<HDon/>'], 'a.xml', { type: 'text/xml' }),
      new File(['khong phai zip'], 'b.zip'),
    ]);
    expect(files.map((f) => f.name)).toEqual(['invoice (3)/invoice.xml', 'a.xml']);
    expect(errors).toHaveLength(1);
  });
});
