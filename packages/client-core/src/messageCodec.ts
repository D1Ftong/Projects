import type { LocalMessage } from "./types.js";

export type ApiChatMessage = {
  id: string;
  text: string;
  createdAt?: string;
  created_at?: string;
  senderId?: string;
  sender_id?: string;
  deliveredTo?: string[];
  readBy?: string[];
  delivered_to?: string[];
  read_by?: string[];
  silent?: boolean;
  scheduledFor?: string;
  scheduled_for?: string;
  dispatchedAt?: string;
  dispatched_at?: string;
  deleteAt?: string;
  delete_at?: string;
  ephemeralSeconds?: number;
  ephemeral_seconds?: number;
  replyToId?: string;
  reply_to_id?: string;
  editedAt?: string;
  edited_at?: string;
  image?: string;
};

export function mapServerMessage(m: ApiChatMessage): LocalMessage {
  const deliveredRaw = m.deliveredTo ?? m.delivered_to;
  const readRaw = m.readBy ?? m.read_by;
  const createdRaw = m.createdAt ?? m.created_at;
  const senderRaw = m.senderId ?? m.sender_id;
  const t =
    typeof createdRaw === "string" ? new Date(createdRaw).getTime() : Number.NaN;
  const replyRaw = m.replyToId ?? m.reply_to_id;
  const editedRaw = m.editedAt ?? m.edited_at;
  const editedMs =
    typeof editedRaw === "string" ? new Date(editedRaw).getTime() : Number.NaN;
  const image =
    typeof m.image === "string" && m.image.trim() !== "" ? m.image.trim() : undefined;
  return {
    id: m.id,
    text: m.text,
    senderId: typeof senderRaw === "string" ? senderRaw : undefined,
    createdAt: Number.isNaN(t) ? Date.now() : t,
    deliveredTo: Array.isArray(deliveredRaw) ? deliveredRaw : [],
    readBy: Array.isArray(readRaw) ? readRaw : [],
    silent: m.silent === true,
    replyToId: typeof replyRaw === "string" && replyRaw.trim() !== "" ? replyRaw : undefined,
    editedAt: Number.isFinite(editedMs) ? editedMs : undefined,
    ...(image !== undefined ? { image } : {}),
    scheduledFor:
      typeof m.scheduledFor === "string"
        ? m.scheduledFor
        : typeof m.scheduled_for === "string"
          ? m.scheduled_for
          : undefined,
    dispatchedAt:
      typeof m.dispatchedAt === "string"
        ? m.dispatchedAt
        : typeof m.dispatched_at === "string"
          ? m.dispatched_at
          : undefined,
    deleteAt:
      typeof m.deleteAt === "string"
        ? m.deleteAt
        : typeof m.delete_at === "string"
          ? m.delete_at
          : undefined,
    ephemeralSeconds:
      typeof m.ephemeralSeconds === "number"
        ? m.ephemeralSeconds
        : typeof m.ephemeral_seconds === "number"
          ? m.ephemeral_seconds
          : undefined,
  };
}

/** Ответ POST /messages иногда в snake_case — не теряем receipt. */
export function parseReceiptArraysFromPostPayload(payload: unknown): {
  deliveredTo: string[];
  readBy: string[];
} {
  if (!payload || typeof payload !== "object") {
    return { deliveredTo: [], readBy: [] };
  }
  const p = payload as Record<string, unknown>;
  const d = p.deliveredTo ?? p.delivered_to;
  const r = p.readBy ?? p.read_by;
  return {
    deliveredTo:
      Array.isArray(d) && d.every((x) => typeof x === "string") ? (d as string[]) : [],
    readBy:
      Array.isArray(r) && r.every((x) => typeof x === "string") ? (r as string[]) : [],
  };
}
