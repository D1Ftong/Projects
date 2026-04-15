import { useLayoutEffect, useRef, useState } from 'react';
import type { LocalMessage } from '../messenger/types';

/** Длительность совпадает с CSS (появление пузыря + blur/spring). */
const ENTER_MS = 700;
const CHAT_SWITCH_SKIP_MS = 480;

/**
 * Класс `message--enter` для сообщений, только что попавших в ленту (та же вкладка чата).
 * После смены чата коротко подавляем анимацию, чтобы не «взрывать» подгруженную историю.
 */
export function useMessageEntrance(chatId: string, messages: LocalMessage[]) {
  const [enteringIds, setEnteringIds] = useState<Set<string>>(() => new Set());
  const chatKeyRef = useRef<string | null>(null);
  const seenRef = useRef<Set<string>>(new Set());
  const skipUntilRef = useRef(0);
  const idsKey = messages.map((m) => m.id).join('\n');

  useLayoutEffect(() => {
    if (chatKeyRef.current === null) {
      chatKeyRef.current = chatId;
      seenRef.current = new Set(messages.map((m) => m.id));
      skipUntilRef.current = Date.now() + CHAT_SWITCH_SKIP_MS;
      return;
    }

    if (chatKeyRef.current !== chatId) {
      chatKeyRef.current = chatId;
      seenRef.current = new Set(messages.map((m) => m.id));
      skipUntilRef.current = Date.now() + CHAT_SWITCH_SKIP_MS;
      setEnteringIds(new Set());
      return;
    }

    const curr = new Set(messages.map((m) => m.id));
    const added: string[] = [];
    for (const id of curr) {
      if (!seenRef.current.has(id)) added.push(id);
    }
    seenRef.current = curr;

    if (added.length === 0) return;
    if (Date.now() < skipUntilRef.current) return;

    setEnteringIds(new Set(added));
    const t = window.setTimeout(() => setEnteringIds(new Set()), ENTER_MS);
    return () => window.clearTimeout(t);
  }, [chatId, idsKey, messages]);

  const isEntering = (id: string) => enteringIds.has(id);

  return { isEntering };
}
