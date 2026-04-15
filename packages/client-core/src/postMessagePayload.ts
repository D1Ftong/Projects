/**
 * Единая сборка JSON-тела POST /api/v1/messages (веб + нативные оболочки).
 * Важно: при отправке только фото поле `text` — пустая строка, а `image` обязан присутствовать.
 */

export type PostMessageOpts = {
  silent?: boolean;
  sendAt?: string;
  ephemeralSeconds?: number;
  replyToMessageId?: string;
  /** data URL (JPEG и т.д.), только непустая строка попадёт в тело */
  image?: string;
};

/**
 * Собирает объект тела запроса. Не использует «ложный» spread, чтобы `image` не терялся
 * из‑за truthy/falsy на экзотических значениях.
 */
export function buildPostMessagePayload(
  chatId: string,
  text: string,
  opts?: PostMessageOpts,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    chatId,
    text: text ?? '',
  };
  if (opts?.silent === true) payload.silent = true;
  if (opts?.sendAt && String(opts.sendAt).trim() !== '')
    payload.sendAt = opts.sendAt;
  if (typeof opts?.ephemeralSeconds === 'number')
    payload.ephemeralSeconds = opts.ephemeralSeconds;
  const rt = opts?.replyToMessageId;
  if (typeof rt === 'string' && rt.trim() !== '')
    payload.replyToMessageId = rt.trim();

  const img = typeof opts?.image === 'string' ? opts.image.trim() : '';
  if (img.length > 0) payload.image = img;

  return payload;
}

/** Для тестов и отладки: можно ли отправить такой запрос на наш API (текст или картинка). */
export function postPayloadHasTextOrImage(payload: Record<string, unknown>): boolean {
  const t = typeof payload.text === 'string' ? payload.text.trim() : '';
  const im = typeof payload.image === 'string' ? payload.image.trim() : '';
  return t.length > 0 || im.length > 0;
}

/** Опции из sendMessage и ref превью в App — единый источник data URL перед POST. */
export function resolveOutgoingImageDataUrl(
  fromSendOpts: string | undefined,
  pendingImageRef: { current: string | null } | undefined,
): string | undefined {
  const a =
    typeof fromSendOpts === 'string' && fromSendOpts.trim() !== ''
      ? fromSendOpts.trim()
      : undefined;
  if (a) return a;
  const b = pendingImageRef?.current?.trim();
  return b && b.length > 0 ? b : undefined;
}
