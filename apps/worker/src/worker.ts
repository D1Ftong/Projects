const intervalMs = Number(process.env.WORKER_TICK_MS ?? 5000);

/**
 * Фоновый процесс. Сейчас — heartbeat.
 * Дальше: чтение `device_tokens` из API/SQLite и отправка push (FCM / APNs) при появлении
 * `FCM_SERVER_KEY`, `APNS_*` и очереди событий (см. README).
 */
console.log("[worker] stub started");
setInterval(() => {
  console.log(`[worker] heartbeat ${new Date().toISOString()}`);
}, intervalMs);
