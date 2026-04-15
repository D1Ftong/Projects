# Messenger MVP

Монорепозиторий: API (Fastify + SQLite), веб-клиент (React + Vite), заглушки gateway/worker.

**Прод-сервер (сборка, перезапуск API, nginx):** см. [`COMMANDS.md`](./COMMANDS.md).
**iPhone (IPA через Capacitor/Xcode):** см. [`apps/web/IOS_RELEASE.md`](./apps/web/IOS_RELEASE.md).

## Структура

- `apps/api` — сообщения, пользователи, auth (SMS/email)
- `apps/web` — UI
- `apps/mobile` — отдельный React Native клиент (Expo) под iOS/Android
- `apps/gateway`, `apps/worker` — минимальные заглушки под будущий realtime/очереди
- `packages/shared` — общий код (`normalizeEmail` и т.д.)
- `infra/` — Docker Compose, примеры env, nginx

## Локально

```bash
npm install
npm run dev:api    # терминал 1
npm run dev:web    # терминал 2
```

Открыть `http://localhost:3000`. API: `http://127.0.0.1:3001`.

## Docker

```bash
docker compose -f infra/compose/docker-compose.local.yml up
```

## Сборка

```bash
npm run build
```

## Mobile release quick start

```bash
# mobile local dev
npm run mobile:dev

# android release artifact (EAS/Codemagic)
cd apps/mobile && npm run build:android:apk
```

Guides:
- `apps/mobile/CODEMAGIC_SETUP.md`
- `apps/mobile/QA_CHECKLIST.md`

## Переменные (фрагмент)

| Переменная | Назначение |
|------------|------------|
| `API_DATA_DIR` | Каталог с `messenger.db` |
| `API_MESSAGES_MAX_PER_CHAT` | Хранить последние N сообщений на чат (синхронно с ответом API) |
| `API_MESSAGES_MAX_TOTAL` | Верхний предел строк в БД |

Полные шаблоны: `infra/env/`.
