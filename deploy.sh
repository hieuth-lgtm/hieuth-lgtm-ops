#!/usr/bin/env bash
# Cài & cập nhật Sổ Bán Hàng trên VPS Ubuntu. Chạy lại để cập nhật bản mới.
#   ./deploy.sh                 -> chạy HTTP trên IP VPS
#   DOMAIN=banhang.vn EMAIL=a@b.vn ./deploy.sh  -> bật HTTPS Let's Encrypt (tên miền đã trỏ về VPS)
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" -eq 0 ] || { echo "Hãy chạy bằng root"; exit 1; }

if ! command -v docker >/dev/null 2>&1; then
  echo ">> Cài Docker..."
  curl -fsSL https://get.docker.com | sh
fi

# VPS 3GB: thêm 2GB swap để build không thiếu RAM
if ! swapon --show | grep -q .; then
  echo ">> Tạo swap 2GB..."
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

rh() { head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'; }
if [ ! -f .env ]; then
  cat > .env <<EOT
POSTGRES_PASSWORD=$(rh 16)
REDIS_PASSWORD=$(rh 16)
GARAGE_RPC_SECRET=$(rh 32)
GARAGE_ADMIN_TOKEN=$(rh 32)
S3_ACCESS_KEY=GK$(rh 12)
S3_SECRET_KEY=$(rh 32)
ADMIN_USERNAME=admin
ADMIN_PASSWORD=Sbh-$(rh 5)
HTTP_PORT=80
HTTPS_PORT=443
COOKIE_SECURE=false
DOMAIN=
EOT
  chmod 600 .env
fi
if [ -n "${DOMAIN:-}" ]; then sed -i "s|^DOMAIN=.*|DOMAIN=$DOMAIN|" .env; fi
DOMAIN=$(grep '^DOMAIN=' .env | cut -d= -f2)

if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow 22/tcp >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
fi

echo ">> Build và khởi động..."
docker compose up -d --build
docker image prune -f >/dev/null

if [ -n "$DOMAIN" ] && ! docker compose run --rm --entrypoint sh certbot -c "test -f /etc/letsencrypt/live/$DOMAIN/fullchain.pem" 2>/dev/null; then
  echo ">> Xin chứng chỉ HTTPS cho $DOMAIN..."
  docker compose --profile https run --rm --entrypoint certbot certbot certonly --webroot -w /var/www/certbot \
    -d "$DOMAIN" --agree-tos --non-interactive ${EMAIL:+--email "$EMAIL"} ${EMAIL:---register-unsafely-without-email}
  sed -i "s|^COOKIE_SECURE=.*|COOKIE_SECURE=true|" .env
  docker compose up -d api
  docker compose restart nginx
fi
[ -n "$DOMAIN" ] && docker compose --profile https up -d certbot

for i in $(seq 1 60); do curl -fs "http://localhost:$(grep '^HTTP_PORT=' .env | cut -d= -f2)/api/healthz" >/dev/null && break; sleep 2; done
IP=$(curl -fsS https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
echo ""
HP=$(grep '^HTTP_PORT=' .env | cut -d= -f2); [ "$HP" = "80" ] && HP="" || HP=":$HP"
echo "XONG. Mở: ${DOMAIN:+https://$DOMAIN}${DOMAIN:-http://$IP$HP}"
echo "Đăng nhập lần đầu: admin / $(grep '^ADMIN_PASSWORD=' .env | cut -d= -f2)  (đổi ngay trong mục Người dùng)"
echo "Sao lưu DB hằng ngày nằm ở: $(pwd)/backups"
