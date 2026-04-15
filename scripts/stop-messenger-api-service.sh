#!/usr/bin/env bash
# Освобождает порт 3001 для `npm run dev:api`: останавливает systemd-юнит,
# который поднимает production API (тот же порт).
set -e
if command -v systemctl >/dev/null 2>&1; then
  if systemctl is-active --quiet messenger-api.service 2>/dev/null; then
    echo "[messenger] Останавливаю messenger-api.service (освобождаю :3001 для dev)"
    systemctl stop messenger-api.service
  fi
fi
