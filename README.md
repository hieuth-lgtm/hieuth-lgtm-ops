# Sổ Bán Hàng – bản máy chủ

| Thành phần | Công nghệ |
|---|---|
| Giao diện quản trị & người dùng | React + TypeScript + Tailwind (thư mục `web/`) |
| API | Go + Gin (thư mục `backend/`) |
| Cơ sở dữ liệu | PostgreSQL 16 |
| Bộ nhớ đệm / phiên đăng nhập | Redis 7 |
| Lưu tệp (XML hoá đơn gốc...) | Garage (tương thích S3), một nút |
| Reverse proxy, HTTPS | Nginx + Let's Encrypt (certbot) |
| Sao lưu | pg_dump tự động 02:00 hằng ngày, giữ 14 bản trong `backups/` |
| Đóng gói | Docker Compose, giới hạn RAM cho VPS 3GB |

## Chạy trên máy Windows
1. Cài và mở **Docker Desktop**.
2. Chuột phải `chay-local.ps1` → **Run with PowerShell**.
3. Trình duyệt tự mở http://localhost:8080. Tài khoản admin và mật khẩu được in ra cửa sổ (lưu trong `.env`).

## Tự động deploy (GitHub Actions)
Mỗi lần có code mới trên nhánh `main`, GitHub chạy test rồi tự cập nhật VPS (`.github/workflows/deploy.yml`).
Thiết lập một lần: chạy `cai-github-deploy.ps1` trên máy Windows đã SSH được vào VPS. Script tạo khoá deploy riêng
trên VPS và lưu 3 secret `VPS_HOST`, `VPS_KNOWN_HOSTS`, `VPS_SSH_KEY` vào repo.

## Đưa lên VPS Ubuntu (lần đầu / thủ công)
```bash
# trên máy anh (PowerShell), trong thư mục dự án:
scp -r . root@IP-VPS:/opt/so-ban-hang
# trên VPS:
cd /opt/so-ban-hang && chmod +x deploy.sh && ./deploy.sh
# có tên miền: DOMAIN=banhang.congty.vn EMAIL=ban@congty.vn ./deploy.sh
```

## Phân quyền
- **Quản trị**: toàn quyền, sửa Cài đặt, quản lý người dùng, khôi phục dữ liệu.
- **Nhân viên**: tạo/sửa báo giá, đơn hàng, phiếu kho, hoá đơn.
- **Chỉ xem**: xem và in.

## Lệnh hay dùng
```
docker compose ps              # trạng thái
docker compose logs -f api     # xem log API
docker compose down            # dừng (dữ liệu vẫn giữ)
```
Khôi phục bản sao lưu: `gunzip -c backups/sbh-XXXX.sql.gz | docker compose exec -T postgres psql -U sbh sbh`

## Cách dữ liệu đồng bộ
Mỗi chứng từ lưu thành một bản ghi JSONB trong PostgreSQL. Trình duyệt đẩy thay đổi lên `/api/sync` gần như ngay lập tức
và kéo thay đổi của người khác mỗi 15 giây (hoặc khi quay lại tab). Góc trên bên phải hiện "Đã lưu / Đang lưu / Mất kết nối".
