#!/usr/bin/env bash
# Смоук-тест API сообщений (нужен запущенный messenger-api).
# Тестовые пользователи: id test-1, test-2 (см. createTestAccounts в server.ts).
# Требуется: curl, jq (для извлечения JWT из /auth/email).
set -euo pipefail
BASE="${1:-http://127.0.0.1:3001}"
echo "=== GET /health ==="
curl -sS "$BASE/health"
echo
echo
echo "=== Получить JWT (test1@example.com → test-1) ==="
TOKEN_JSON=$(curl -sS -X POST "$BASE/api/v1/auth/email" \
  -H "Content-Type: application/json" \
  -d '{"email":"test1@example.com"}')
echo "$TOKEN_JSON" | head -c 200
echo "..."
TOKEN=$(echo "$TOKEN_JSON" | jq -r '.accessToken // empty')
if [[ -z "$TOKEN" ]]; then
  echo "Ошибка: нет accessToken (нужен существующий аккаунт test1@example.com)" >&2
  exit 1
fi
AUTH=(-H "Authorization: Bearer ${TOKEN}")
echo
echo
echo "=== POST message (dm:test-1:test-2 от test-1, sender из JWT) ==="
curl -sS -X POST "$BASE/api/v1/messages" \
  "${AUTH[@]}" \
  -H "Content-Type: application/json" \
  -d '{"chatId":"dm:test-1:test-2","text":"smoke-test"}'
echo
echo
echo "=== GET messages (test-1, авторизован) ==="
curl -sS "${AUTH[@]}" "$BASE/api/v1/messages?chatId=dm%3Atest-1%3Atest-2"
echo
echo
echo "=== Получить JWT test-2 ==="
TOKEN2_JSON=$(curl -sS -X POST "$BASE/api/v1/auth/email" \
  -H "Content-Type: application/json" \
  -d '{"email":"test2@example.com"}')
TOKEN2=$(echo "$TOKEN2_JSON" | jq -r '.accessToken // empty')
AUTH2=(-H "Authorization: Bearer ${TOKEN2}")
echo
echo "=== GET messages (test-2 синхрон → доставлено test-1) ==="
curl -sS "${AUTH2[@]}" "$BASE/api/v1/messages?chatId=dm%3Atest-1%3Atest-2"
echo
echo
echo "=== GET + ackRead=1 (test-2 прочитал) ==="
curl -sS "${AUTH2[@]}" "$BASE/api/v1/messages?chatId=dm%3Atest-1%3Atest-2&ackRead=1"
echo
echo
echo "=== POST read (идемпотентно) ==="
curl -sS -X POST "$BASE/api/v1/messages/read" \
  "${AUTH2[@]}" \
  -H "Content-Type: application/json" \
  -d '{"chatId":"dm:test-1:test-2"}'
echo
echo
echo "OK"
