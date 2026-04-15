#!/usr/bin/env bash
# Проверка маршрутов друзьев на уже запущенном API (локально или по SSH).
# Использование: ./scripts/verify-api-friends.sh http://127.0.0.1:3001
set -euo pipefail
BASE="${1:-http://127.0.0.1:3001}"
echo "GET $BASE/api/v1/meta"
code=$(curl -sS -o /tmp/nodum-meta.json -w "%{http_code}" "$BASE/api/v1/meta" || true)
cat /tmp/nodum-meta.json 2>/dev/null || true
echo ""
if [[ "$code" != "200" ]]; then
  echo "Ожидался HTTP 200, получен $code — запрос не доходит до Node или старая сборка."
  exit 1
fi
if ! grep -q '"friends":true' /tmp/nodum-meta.json 2>/dev/null; then
  echo "В ответе /api/v1/meta нет friends:true — обновите и пересоберите API."
  exit 1
fi
echo "OK: маршрут /api/v1/meta доступен, флаг friends включён."
