#!/bin/sh
# Có chứng chỉ Let's Encrypt cho DOMAIN thì bật HTTPS, chưa có thì chạy HTTP.
set -e
pick() {
  if [ -n "$DOMAIN" ] && [ -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then
    sed "s/__DOMAIN__/$DOMAIN/g" /etc/nginx/sbh/https.conf > /etc/nginx/conf.d/sbh.conf
  else
    cp /etc/nginx/sbh/http.conf /etc/nginx/conf.d/sbh.conf
  fi
}
pick
( while :; do sleep 21600; pick; nginx -s reload; done ) &
exec nginx -g 'daemon off;'
