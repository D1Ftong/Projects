/**
 * Подстраховки для PATCH/DELETE сообщений: задержка повтора и разбор ошибки API.
 */

export const API_RETRY_DELAY_MS = 400;

export function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export function shouldRetryHttpStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

export function errorTextFromParsedBody(parsed: unknown): string | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const o = parsed as { error?: unknown; message?: unknown };
  if (typeof o.error === 'string' && o.error.trim() !== '') return o.error.trim();
  if (typeof o.message === 'string' && o.message.trim() !== '')
    return o.message.trim();
  return null;
}

/**
 * Текст ошибки для PATCH/DELETE сообщений. У Fastify при 404 маршрута в `message`
 * лежит «Route PATCH:/… not found», а в `error` — короткое «Not Found»; для подсказки
 * про VITE_API_ORIGIN нужен именно `message`.
 */
function errorTextForHttpAction(parsed: unknown): string | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const o = parsed as { error?: unknown; message?: unknown };
  const err = typeof o.error === 'string' ? o.error.trim() : '';
  const msg = typeof o.message === 'string' ? o.message.trim() : '';
  if (
    msg &&
    /\broute\b/i.test(msg) &&
    /not found/i.test(msg.toLowerCase())
  ) {
    return msg;
  }
  if (err) return err;
  if (msg) return msg;
  return null;
}

/** Текст ошибки из POST (Zod/Fastify кладут смысл в `message`, не только в `error`). */
export function extractPostMessageErrorText(parsed: unknown): string | undefined {
  if (!parsed || typeof parsed !== 'object') return undefined;
  const o = parsed as { error?: unknown; message?: unknown };
  if (typeof o.error === 'string' && o.error.trim() !== '') return o.error.trim();
  if (typeof o.message === 'string' && o.message.trim() !== '')
    return o.message.trim();
  return undefined;
}

/** Англоязычные ответы прокси/валидации — показываем понятный текст у композера. */
export function friendlyPostMessageError(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim();
  if (!s) return undefined;
  const low = s.toLowerCase();
  if (low === 'text is required' || low.includes('text is required')) {
    return 'Нужен текст или изображение';
  }
  return s;
}

/**
 * 404 из-за неверного базового URL / дубля `/api` (нет маршрута у Fastify и т.п.).
 * Не путать с 404 «сообщение не найдено» — там нужен текст сервера, а не подсказка про origin.
 */
function looksLikeMissingHttpRoute404(message: string): boolean {
  const s = message.trim();
  const low = s.toLowerCase();
  // Fastify при отсутствии маршрута: "Route PATCH:/api/v1/messages/... not found"
  // (дубль `/api` в origin даёт именно это, а не «сообщение не найдено».)
  if (/\broute\b/i.test(s) && /not found/i.test(low)) return true;
  return false;
}

/** Понятный текст при типичных сбоях (Fastify 404 маршрута, неверный base URL). */
export function humanizeMessageActionError(
  status: number,
  parsed: unknown,
  fallback: string,
): string {
  const raw = errorTextForHttpAction(parsed);
  if (
    status === 404 &&
    typeof raw === 'string' &&
    looksLikeMissingHttpRoute404(raw)
  ) {
    return 'Запрос к API не найден. Проверьте VITE_API_ORIGIN (не дублируйте /api в конце) и перезагрузите страницу.';
  }
  return raw ?? fallback;
}
