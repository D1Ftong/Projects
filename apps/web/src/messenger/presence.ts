/** Считаем «в сети», если активность была не позже этого окна (мс). */
export const PRESENCE_ONLINE_MS = 120_000;

/** Старше этого интервала показываем «давно не был в сети», а не тысячи часов. */
const PRESENCE_STALE_MS = 30 * 24 * 60 * 60 * 1000;

/** Нормализация ответа API (число мс или ISO-строка). */
export function normalizeLastSeenMs(raw: unknown): number | null {
  if (raw == null) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const n = Date.parse(raw);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Подпись под именем в шапке чата и признак для зелёной/серой точки.
 * `lastSeenAt` — время последней активности на сервере (мс с epoch).
 */
export function peerPresenceLabel(
  lastSeenAt: number | null | undefined,
  now: number,
): { online: boolean; text: string } {
  const ts = normalizeLastSeenMs(lastSeenAt);
  if (ts != null) {
    const diff = now - ts;
    if (diff >= 0 && diff < PRESENCE_ONLINE_MS) {
      return { online: true, text: 'в сети' };
    }
    if (diff < 0) {
      return { online: false, text: 'был в сети только что' };
    }
    if (diff >= PRESENCE_STALE_MS) {
      return { online: false, text: 'давно не был в сети' };
    }
    const minutes = Math.floor(diff / 60_000);
    if (diff < 60 * 60 * 1000) {
      const m = Math.max(1, minutes);
      return { online: false, text: `был в сети ${m} мин назад` };
    }
    const hours = Math.floor(diff / 3_600_000);
    const h = Math.max(1, hours);
    return { online: false, text: `был в сети ${h} ч назад` };
  }
  return { online: false, text: 'давно не был в сети' };
}
