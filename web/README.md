# Sổ Bán Hàng – Quản lý bán hàng, hoá đơn & thuế GTGT

Web app (React + TypeScript + Tailwind) gồm 2 phân hệ:

**1. Bán hàng**: hàng hoá/dịch vụ, khách hàng/NCC, báo giá (in/PDF, nhân bản, chuyển thành đơn hàng), đơn hàng (luồng Báo giá → Đơn → Xuất kho → Hoá đơn → Thu tiền, công nợ), phiếu xuất kho mẫu 02-VT / phiếu nhập kho 01-VT, tồn kho theo thời gian thực với giá vốn bình quân, cảnh báo sắp hết hàng.

**2. Hoá đơn & thuế**: hoá đơn bán ra/mua vào, nhập hàng loạt file XML hoá đơn điện tử (chuẩn TT78/QĐ1450), hoá đơn điều chỉnh/thay thế/huỷ, kiểm tra điều kiện khấu trừ (thanh toán tiền mặt từ 5 triệu), tờ khai 01/GTGT tự động theo quý/tháng (tự chuyển [43] → [22] kỳ sau), bảng kê bán ra/mua vào theo thuế suất, phụ lục giảm thuế 8% (NQ 204/2025/QH15), xuất Excel (CSV), in tờ khai.

## Chạy trên máy
```bash
npm install
npm run dev        # mở http://localhost:5173
npm test           # 12 bài test cho phần tính tiền, thuế, tờ khai, đọc XML
npm run build      # bản build tĩnh trong dist/ (deploy Vercel/Netlify được ngay)
```

## Nguyên tắc tính toán
- Tiền VND là số nguyên, số lượng tối đa 3 chữ số thập phân, nhân bằng số nguyên để tránh sai số dấu phẩy động.
- Thuế tính theo từng dòng, làm tròn đến đồng; tổng hợp theo thuế suất.
- Hoá đơn nhập từ XML giữ nguyên số liệu tổng hợp thuế suất trên hoá đơn gốc.
- 8% kê khai vào chỉ tiêu [32]/[33] cùng nhóm 10%.

## Lưu ý
- Dữ liệu hiện lưu trong trình duyệt (localStorage). Dùng Cài đặt → Sao lưu để xuất JSON.
- Ứng dụng không phát hành hoá đơn điện tử có giá trị pháp lý; bản in hoá đơn là bản thể hiện tham khảo.
