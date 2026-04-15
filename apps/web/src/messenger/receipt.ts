import type { LocalMessage } from './types';

/**
 * Статус исходящего к peerUserId: `read` / `delivered` или `null`.
 * В UI при `null` (и не `sending`) — одна серая галочка: «Отправлено» или «Доставлено» по `deliveredTo`;
 * лоадер только пока `sending`.
 */
export function dmReceiptState(
  m: LocalMessage,
  peerUserId: string
): 'delivered' | 'read' | null {
  if (m.sending) return null;
  const read = m.readBy ?? [];
  const delivered = m.deliveredTo ?? [];
  if (read.includes(peerUserId)) return 'read';
  if (delivered.includes(peerUserId)) return 'delivered';
  return null;
}

/** Соединяем ответ сервера с кэшем: id из receipt не теряются при гонках/кэше. */
export function mergeMessagesWithReceipts(
  prev: LocalMessage[] | undefined,
  next: LocalMessage[]
): LocalMessage[] {
  const mergeArr = (a: string[] | undefined, b: string[] | undefined): string[] =>
    [...new Set([...(a ?? []), ...(b ?? [])])];
  const map = new Map<string, LocalMessage>();
  for (const m of prev ?? []) {
    map.set(m.id, { ...m });
  }
  for (const m of next) {
    const o = map.get(m.id);
    const { sending: _snd, ...restO } = o ?? {};
    const hasServerImage =
      typeof m.image === "string" && m.image.trim() !== "";
    map.set(m.id, {
      ...restO,
      ...m,
      deliveredTo: mergeArr(o?.deliveredTo, m.deliveredTo),
      readBy: mergeArr(o?.readBy, m.readBy),
      /** Не затираем data URL, если сервер не прислал поле (узкий ответ / гонка). */
      image: hasServerImage ? m.image!.trim() : restO?.image,
    });
  }
  return [...map.values()].sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * Входящие сообщения, которые для текущего пользователя ещё «непрочитаны».
 * Сервер кладёт selfId в readBy при открытии чата (GET ackRead / POST read) — это
 * синхронизируется между устройствами. Локальный peerLastOpenedAt остаётся запасным
 * курсором, если в сообщении нет квитанции (старые данные).
 */
export function unreadIncomingCount(
  messages: LocalMessage[],
  _peerId: string,
  selfId: string,
  lastOpenedAt: number
): number {
  return messages.filter((m) => {
    if (!m.senderId) return false;
    if (m.senderId === selfId) return false;
    if (m.readBy?.includes(selfId)) return false;
    if (m.createdAt <= lastOpenedAt) return false;
    return true;
  }).length;
}

export function lastActivityAt(messages: LocalMessage[]): number {
  if (messages.length === 0) return 0;
  return Math.max(...messages.map((m) => m.createdAt));
}

/** Время «последнего открытия» чата с peer (для счётчика непрочитанных). */
export function getPeerLastOpenedCursor(
  peerId: string,
  peerLastOpenedAt: Record<string, number>
): number {
  return peerLastOpenedAt[peerId] ?? 0;
}
