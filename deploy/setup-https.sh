#!/usr/bin/env bash
# One-time setup: https://pms.3core21.com (+ www) for Mstay PMS.
#   sudo bash deploy/setup-https.sh
# 1. gets a Let's Encrypt certificate for both names (webroot, auto-renews; nginx reloads after a renewal)
# 2. installs deploy/nginx-mstay.conf: nginx → 127.0.0.1:5001
# 3. .env: HOST=127.0.0.1 (app no longer answers on <IP>:5001), NODE_ENV=production (login cookie HTTPS-only);
#    restarts Mstay in the shared PM2
# 4. firewall: opens 443, closes 5001
# Safe to re-run (an existing certificate is kept until it is due for renewal).
set -euo pipefail

DOMAIN=pms.3core21.com
WWW=www.$DOMAIN
HERE="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$(dirname "$HERE")"
ENV_FILE="$APP_DIR/.env"
SITE=/etc/nginx/sites-available/mstay
WEBROOT=/var/lib/letsencrypt-webroot
PM2="env PM2_HOME=/home/deploy/.pm2 pm2"

[ "$(id -u)" = 0 ] || { echo "Run with sudo: sudo bash deploy/setup-https.sh"; exit 1; }

echo "== 1. certificate"
command -v certbot >/dev/null || { apt-get update -q && apt-get install -y -q certbot; }
mkdir -p "$WEBROOT"

if [ ! -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then
  echo "   temporary http-only site for the certificate check"
  cat > "$SITE" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN $WWW;
    location /.well-known/acme-challenge/ { root $WEBROOT; }
    location / { return 404; }
}
EOF
  ln -sf "$SITE" /etc/nginx/sites-enabled/mstay
  nginx -t && systemctl reload nginx

  certbot certonly --webroot -w "$WEBROOT" -d "$DOMAIN" -d "$WWW" \
    --agree-tos --register-unsafely-without-email --non-interactive \
    --deploy-hook "systemctl reload nginx"
else
  echo "   certificate already there, skipping"
fi

echo "== 2. nginx site"
cp "$SITE" "$SITE.bak" 2>/dev/null || true
install -m 644 "$HERE/nginx-mstay.conf" "$SITE"
ln -sf "$SITE" /etc/nginx/sites-enabled/mstay
if ! nginx -t; then
  echo "nginx config test failed — putting the previous site back"
  if [ -f "$SITE.bak" ]; then cp "$SITE.bak" "$SITE"; else rm -f /etc/nginx/sites-enabled/mstay; fi
  nginx -t && systemctl reload nginx
  exit 1
fi
systemctl reload nginx
rm -f "$SITE.bak"

echo "== 3. app: listen on 127.0.0.1 only, production mode"
set_env() {  # set_env KEY VALUE — replace the line, or add it; keeps the file's owner, group and mode
  local owner mode
  owner=$(stat -c '%U:%G' "$ENV_FILE"); mode=$(stat -c '%a' "$ENV_FILE")
  if grep -q "^$1=" "$ENV_FILE"; then sed -i "s|^$1=.*|$1=$2|" "$ENV_FILE"; else echo "$1=$2" >> "$ENV_FILE"; fi
  chown "$owner" "$ENV_FILE"; chmod "$mode" "$ENV_FILE"
}
set_env HOST 127.0.0.1
set_env NODE_ENV production
sudo -u deploy $PM2 restart Mstay
sudo -u deploy $PM2 save

echo "== 4. firewall: open https (443), close 5001"
ufw allow 443/tcp comment 'https (nginx)'
ufw delete allow 5001/tcp >/dev/null 2>&1 || true
ufw deny 5001/tcp comment 'Mstay: only through https://pms.3core21.com'

echo "== 5. check"
sleep 5
printf '   https://%s/login → ' "$DOMAIN"; curl -s -o /dev/null -w '%{http_code}\n' --max-time 10 "https://$DOMAIN/login" || echo "FAILED"
printf '   https://%s → ' "$WWW";          curl -s -o /dev/null -w '%{http_code} → %{redirect_url}\n' --max-time 10 "https://$WWW/" || echo "FAILED"
IP=$(curl -s -4 --max-time 5 ifconfig.me || true)
if [ -n "$IP" ]; then
  printf '   http://%s:5001 (should be refused) → ' "$IP"
  curl -s -o /dev/null -w '%{http_code}\n' --max-time 5 "http://$IP:5001/" || echo "refused (good)"
fi

echo
echo "Done: https://$DOMAIN"
