/** Идентификатор личного чата на API (два user id в отсортированном порядке). */
export function dmChatId(userIdA: string, userIdB: string): string {
  return `dm:${[userIdA, userIdB].sort().join(":")}`;
}

function sameDmPeerId(a: string, b: string): boolean {
  const x = a.trim();
  const y = b.trim();
  if (x === y) return true;
  if (x.toLowerCase() === y.toLowerCase()) return true;
  const nx = x.replace(/-/g, "").toLowerCase();
  const ny = y.replace(/-/g, "").toLowerCase();
  return nx.length === 32 && ny.length === 32 && nx === ny;
}

/** Второй участник ЛС по `dm:…` и своему id. */
export function otherPeerInDm(chatId: string, myUserId: string): string | null {
  if (!chatId.startsWith("dm:")) return null;
  const parts = chatId.slice(3).split(":");
  if (parts.length !== 2) return null;
  const [a, b] = parts;
  if (sameDmPeerId(a, myUserId)) return b;
  if (sameDmPeerId(b, myUserId)) return a;
  return null;
}
