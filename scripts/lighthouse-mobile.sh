#!/usr/bin/env bash
# Мобильный Lighthouse: сборка web, vite preview на свободном порту, отчёт HTML в корне репо.
#
# Использование (из корня репозитория):
#   bash scripts/lighthouse-mobile.sh
#   bash scripts/lighthouse-mobile.sh http://127.0.0.1:4173   # свой уже поднятый preview
#
# Требуется Chrome/Chromium: задайте CHROME_PATH или установите google-chrome / chromium.
# В отчёте Performance смотрите CLS (layout shift); горизонтальный overflow Lighthouse не ловит.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${ROOT}/lighthouse-mobile-report.html"

resolve_chrome() {
  if [[ -n "${CHROME_PATH:-}" && -x "${CHROME_PATH}" ]]; then
    echo "${CHROME_PATH}"
    return 0
  fi
  local c
  for c in \
    /usr/bin/google-chrome-stable \
    /usr/bin/google-chrome \
    /usr/bin/chromium \
    /usr/bin/chromium-browser; do
    if [[ -x "$c" ]]; then
      echo "$c"
      return 0
    fi
  done
  return 1
}

pick_free_port() {
  python3 -c "import socket; s=socket.socket(); s.bind(('127.0.0.1',0)); print(s.getsockname()[1]); s.close()"
}

cd "$ROOT"
CHROME_BIN="$(resolve_chrome)" || {
  echo "lighthouse-mobile: не найден Chrome/Chromium. Установите браузер или задайте CHROME_PATH." >&2
  exit 1
}
export CHROME_PATH="${CHROME_BIN}"

SKIP_PREVIEW=0
URL=""
if [[ "${1:-}" == http://* || "${1:-}" == https://* ]]; then
  URL="$1"
  SKIP_PREVIEW=1
fi

npm run build -w @messenger/web

PREVIEW_PID=""
cleanup() {
  if [[ -n "${PREVIEW_PID}" ]] && kill -0 "${PREVIEW_PID}" 2>/dev/null; then
    kill "${PREVIEW_PID}" 2>/dev/null || true
  fi
}
trap cleanup EXIT

if [[ "$SKIP_PREVIEW" -eq 0 ]]; then
  PREVIEW_PORT="$(pick_free_port)"
  URL="http://127.0.0.1:${PREVIEW_PORT}"
  npm run preview -w @messenger/web -- --host 127.0.0.1 --port "${PREVIEW_PORT}" --strictPort &
  PREVIEW_PID=$!
fi

for _ in $(seq 1 60); do
  if curl -sf -o /dev/null "${URL}/"; then
    break
  fi
  sleep 0.5
done

if ! curl -sf -o /dev/null "${URL}/"; then
  echo "lighthouse-mobile: не дождались ${URL}" >&2
  exit 1
fi

npx --yes lighthouse@11.4.0 "${URL}" \
  --form-factor=mobile \
  --only-categories=performance,accessibility,best-practices,seo \
  --output=html \
  --output-path="${OUT}" \
  --chrome-flags="--headless=new --no-sandbox --disable-gpu" \
  --quiet

echo "lighthouse-mobile: отчёт → ${OUT}"
