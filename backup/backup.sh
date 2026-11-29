#!/bin/sh
# Sao lưu PostgreSQL mỗi ngày lúc 02:00 (giờ VN), giữ 14 bản gần nhất.
mkdir -p /backups
while :; do
  now=$(date +%H%M)
  if [ "$now" = "0200" ] || [ ! -f /backups/.first ]; then
    f="/backups/sbh-$(date +%Y%m%d-%H%M).sql.gz"
    if pg_dump -h postgres -U "$POSTGRES_USER" "$POSTGRES_DB" | gzip > "$f.tmp" && [ -s "$f.tmp" ]; then
      mv "$f.tmp" "$f"; touch /backups/.first; echo "Đã sao lưu $f"
      ls -1t /backups/sbh-*.sql.gz | tail -n +15 | while read -r old; do rm -f "$old"; done
    else
      rm -f "$f.tmp"; echo "Sao lưu lỗi, thử lại sau 5 phút"; sleep 240
    fi
    sleep 61
  fi
  sleep 30
done
