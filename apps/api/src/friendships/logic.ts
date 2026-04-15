import type { PersistFriendship } from "../persistState.js";
import { idsMatch } from "../ids.js";

export type FriendRelation = "none" | "friends" | "outgoing" | "incoming" | "self";

export type PublicFriendRow = {
  id: string;
  firstName: string;
  lastName?: string;
  username: string;
  avatar?: string;
  /** Тема карточки профиля (для списков друзей и т.п.). */
  profileTheme?: string;
};

export function findFriendshipRow(
  rows: PersistFriendship[],
  a: string,
  b: string,
): PersistFriendship | undefined {
  return rows.find(
    (f) =>
      (idsMatch(f.requesterId, a) && idsMatch(f.addresseeId, b)) ||
      (idsMatch(f.requesterId, b) && idsMatch(f.addresseeId, a)),
  );
}

export function getFriendRelation(
  rows: PersistFriendship[],
  me: string,
  peerId: string,
): FriendRelation {
  if (idsMatch(me, peerId)) return "self";
  const r = findFriendshipRow(rows, me, peerId);
  if (!r) return "none";
  if (r.status === "accepted") return "friends";
  if (idsMatch(r.requesterId, me)) return "outgoing";
  return "incoming";
}

/** Входящие заявки: я — addressee, статус pending. */
export function countIncomingPendingRequests(
  rows: PersistFriendship[],
  me: string,
): number {
  let n = 0;
  for (const f of rows) {
    if (f.status !== "pending") continue;
    if (idsMatch(f.addresseeId, me)) n += 1;
  }
  return n;
}

/** Входящие необработанные заявки: заявитель → публичные поля профиля. */
export function listIncomingPendingFriends(
  rows: PersistFriendship[],
  me: string,
  resolveUserById: (id: string) => PublicFriendRow | undefined,
): PublicFriendRow[] {
  const list: PublicFriendRow[] = [];
  for (const f of rows) {
    if (f.status !== "pending") continue;
    if (!idsMatch(f.addresseeId, me)) continue;
    const u = resolveUserById(f.requesterId);
    if (u) list.push(u);
  }
  return list;
}

/** Исходящие заявки: я — requester, статус pending → адресат. */
export function listOutgoingPendingFriends(
  rows: PersistFriendship[],
  me: string,
  resolveUserById: (id: string) => PublicFriendRow | undefined,
): PublicFriendRow[] {
  const list: PublicFriendRow[] = [];
  for (const f of rows) {
    if (f.status !== "pending") continue;
    if (!idsMatch(f.requesterId, me)) continue;
    const u = resolveUserById(f.addresseeId);
    if (u) list.push(u);
  }
  return list;
}

export function listAcceptedFriends(
  rows: PersistFriendship[],
  me: string,
  resolveUserById: (id: string) => PublicFriendRow | undefined,
): PublicFriendRow[] {
  const list: PublicFriendRow[] = [];
  const seen = new Set<string>();
  for (const f of rows) {
    if (f.status !== "accepted") continue;
    let other: string | null = null;
    if (idsMatch(f.requesterId, me)) other = f.addresseeId;
    else if (idsMatch(f.addresseeId, me)) other = f.requesterId;
    else continue;
    if (!other || seen.has(other)) continue;
    seen.add(other);
    const u = resolveUserById(other);
    if (!u) continue;
    list.push(u);
  }
  return list;
}

/** Заявка в друзья / взаимная заявка → принятие. */
export function applyFriendRequest(
  rows: PersistFriendship[],
  me: string,
  peerId: string,
): { status: "friends" | "outgoing"; persist: boolean } {
  const existing = findFriendshipRow(rows, me, peerId);
  if (existing?.status === "accepted") {
    return { status: "friends", persist: false };
  }
  if (existing?.status === "pending") {
    if (idsMatch(existing.requesterId, me)) {
      return { status: "outgoing", persist: false };
    }
    existing.status = "accepted";
    return { status: "friends", persist: true };
  }
  rows.push({
    requesterId: me,
    addresseeId: peerId,
    status: "pending",
    createdAt: new Date().toISOString(),
  });
  return { status: "outgoing", persist: true };
}

export function applyFriendAccept(
  rows: PersistFriendship[],
  me: string,
  peerId: string,
): { ok: true } | { ok: false; error: string } {
  const row = rows.find(
    (f) =>
      idsMatch(f.requesterId, peerId) &&
      idsMatch(f.addresseeId, me) &&
      f.status === "pending",
  );
  if (!row) return { ok: false, error: "Заявка не найдена" };
  row.status = "accepted";
  return { ok: true };
}

/** Отмена заявки (pending) или удаление из друзей (accepted). */
export function applyFriendCancel(
  rows: PersistFriendship[],
  me: string,
  peerId: string,
): { ok: true } | { ok: false; error: string } {
  const row = findFriendshipRow(rows, me, peerId);
  if (!row) return { ok: false, error: "Не найдено" };
  const idx = rows.indexOf(row);
  if (idx === -1) return { ok: false, error: "Не найдено" };
  rows.splice(idx, 1);
  return { ok: true };
}
