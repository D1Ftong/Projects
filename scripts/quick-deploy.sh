#!/usr/bin/env bash
# Сборка API + web, перезапуск Node API, reload nginx. Вызывать после правок в коде.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

npm run build -w @messenger/api
npm run build -w @messenger/web

pkill -f 'apps/api/dist/server.js' || true
sleep 2

nohup node --env-file=apps/api/.env apps/api/dist/server.js >> /tmp/messenger-api.log 2>&1 &

for _ in $(seq 1 20); do
  if curl -sS --max-time 2 http://127.0.0.1:3001/health >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

curl -sS http://127.0.0.1:3001/health
echo
curl -sS http://127.0.0.1:3001/api/v1/meta | head -c 220
echo

sudo nginx -t
sudo systemctl reload nginx

echo "quick-deploy: готово"
