# Nodum — шпаргалка команд (сборка, API, nginx)

Корень проекта на сервере: **`/opt/messenger-app`**

- API слушает **`127.0.0.1:3001`** (переменные в `apps/api/.env`).
- Статика SPA: **`apps/web/dist`** (у nginx обычно `root` указывает сюда).
- Прокси: весь префикс **`/api/`** → Node.

---

## Сборка

```bash
cd /opt/messenger-app
npm run build -w @messenger/api
npm run build -w @messenger/web
```

Только API или только фронт — как выше, одна строка с нужным `-w`.

---

## Перезапуск API (после сборки)

Остановить текущий процесс:

```bash
pkill -f 'apps/api/dist/server.js'
```

Запустить снова (лог в `/tmp/messenger-api.log`):

```bash
cd /opt/messenger-app
nohup node --env-file=apps/api/.env apps/api/dist/server.js >> /tmp/messenger-api.log 2>&1 &
```

Один цикл «собрать и перезапустить»:

```bash
cd /opt/messenger-app && npm run build -w @messenger/api && \
pkill -f 'apps/api/dist/server.js'; sleep 1; \
nohup node --env-file=apps/api/.env apps/api/dist/server.js >> /tmp/messenger-api.log 2>&1 &
```

**Рекомендуется после каждой правки** (API + web + nginx, с ожиданием подъёма порта):

```bash
bash /opt/messenger-app/scripts/quick-deploy.sh
```

После изменений **только фронта** достаточно `npm run build -w @messenger/web` и обновления страницы (nginx отдаёт новый `dist`).

---

## Проверки

```bash
curl -sS http://127.0.0.1:3001/health
curl -sS http://127.0.0.1:3001/api/v1/meta
```

В ответе `/api/v1/meta` должно быть `"friends":true` — значит до API доходит актуальный код.

```bash
npm run verify:api:meta
# или
bash /opt/messenger-app/scripts/verify-api-friends.sh http://127.0.0.1:3001
```

Процессы API:

```bash
pgrep -af 'apps/api/dist/server.js'
```

Лог:

```bash
tail -f /tmp/messenger-api.log
```

---

## Nginx

После правок конфига:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

---

## Docker (из репозитория)

```bash
cd /opt/messenger-app
npm run docker:build:prod
docker compose -f infra/compose/docker-compose.prod.yml up -d
```

---

## Данные SQLite

Каталог БД по умолчанию: `apps/api/data` (относительно cwd процесса). Для постоянного тома задайте **`API_DATA_DIR`** в `.env` и смонтируйте каталог на хосте.

---

## Мобильный аудит (локально)

После сборки поднимает `vite preview`, гоняет **Lighthouse mobile**, сохраняет HTML-отчёт в корень репозитория:

```bash
cd /opt/messenger-app
# Нужен Chrome/Chromium (или CHROME_PATH=/path/to/chrome)
bash scripts/lighthouse-mobile.sh
# Уже подняли preview вручную:
# bash scripts/lighthouse-mobile.sh http://127.0.0.1:4173
```

В CI: workflow **Mobile Lighthouse** (`.github/workflows/mobile-lighthouse.yml`) — артефакт `lighthouse-report.json`.

**BrowserStack / LambdaTest** с реальными девайсами требуют ваших учётных данных. Заготовка: `.github/workflows/browserstack-placeholder.yml` и комментарии внутри — подставьте секреты и замените шаги на свой сценарий (Appium / официальный action).

**Ручной смоук (рекомендуется перед релизом):** iPhone (PWA «на экран домой», клавиатура в чате), один Android (Samsung Internet или Chrome), проверка списка чатов и одного диалога на ширине ~390px и ландшафт.
