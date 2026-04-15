// @ts-nocheck — перегрузки app.get/post с @fastify/websocket и requireAuth; как в server.ts
import type { FastifyInstance } from "fastify";
import type { PersistFriendship } from "../persistState.js";
import { idsMatch } from "../ids.js";
import {
  applyFriendAccept,
  applyFriendCancel,
  applyFriendRequest,
  countIncomingPendingRequests,
  getFriendRelation,
  listAcceptedFriends,
  listIncomingPendingFriends,
  listOutgoingPendingFriends,
  type PublicFriendRow,
} from "./logic.js";

type ResolveUser = (raw: string) => PublicFriendRow | undefined;

export function registerFriendshipRoutes(
  app: FastifyInstance,
  deps: {
    requireAuth: (req: unknown, reply: unknown) => Promise<void>;
    getRows: () => PersistFriendship[];
    persist: () => void;
    resolveUserById: ResolveUser;
    /** Уведомить пользователей по WebSocket обновить список друзей / заявок. */
    notifyFriendsChanged?: (userIds: string[]) => void;
  },
): void {
  const { requireAuth, getRows, persist, resolveUserById, notifyFriendsChanged } =
    deps;

  app.get(
    "/api/v1/friends",
    { preHandler: requireAuth },
    async (req: { userId: string }) => {
      const rows = getRows();
      const uid = req.userId;
      return {
        friends: listAcceptedFriends(rows, uid, resolveUserById),
        incomingPendingCount: countIncomingPendingRequests(rows, uid),
        incomingPending: listIncomingPendingFriends(rows, uid, resolveUserById),
        outgoingPending: listOutgoingPendingFriends(rows, uid, resolveUserById),
      };
    },
  );

  app.get(
    "/api/v1/friends/status",
    { preHandler: requireAuth },
    async (
      req: { userId: string; query: { peerId?: string } },
      reply: { status: (n: number) => { send: (b: unknown) => unknown } },
    ) => {
      const rawPeer = req.query.peerId?.trim();
      if (!rawPeer) {
        return reply.status(400).send({ error: "peerId is required" });
      }
      const peerUser = resolveUserById(rawPeer);
      if (!peerUser) {
        return reply.status(404).send({ error: "User not found" });
      }
      const rel = getFriendRelation(getRows(), req.userId, peerUser.id);
      const status = rel === "self" ? "none" : rel;
      return { status };
    },
  );

  const postPeerBody = {
    type: "object",
    required: ["peerId"],
    properties: {
      peerId: { type: "string", minLength: 1 },
    },
  } as const;

  app.post(
    "/api/v1/friends/request",
    {
      preHandler: requireAuth,
      schema: { body: postPeerBody },
    },
    async (
      req: { userId: string; body: { peerId: string } },
      reply: { status: (n: number) => { send: (b: unknown) => unknown } },
    ) => {
      const rawPeer = req.body.peerId.trim();
      const me = req.userId;
      const peerUser = resolveUserById(rawPeer);
      const peerId = peerUser?.id;
      if (!peerId) {
        return reply.status(400).send({ error: "Некорректный peer" });
      }
      if (idsMatch(peerId, me)) {
        return reply.status(400).send({ error: "Некорректный peer" });
      }
      const { status, persist: needPersist } = applyFriendRequest(
        getRows(),
        me,
        peerId,
      );
      if (needPersist) persist();
      if (needPersist && notifyFriendsChanged) {
        if (status === "outgoing") {
          notifyFriendsChanged([peerId]);
        } else if (status === "friends") {
          notifyFriendsChanged([me, peerId]);
        }
      }
      return { status };
    },
  );

  app.post(
    "/api/v1/friends/accept",
    {
      preHandler: requireAuth,
      schema: { body: postPeerBody },
    },
    async (
      req: { userId: string; body: { peerId: string } },
      reply: { status: (n: number) => { send: (b: unknown) => unknown } },
    ) => {
      const rawPeer = req.body.peerId.trim();
      const me = req.userId;
      const peerUser = resolveUserById(rawPeer);
      const peerId = peerUser?.id;
      if (!peerId) {
        return reply.status(400).send({ error: "peerId is required" });
      }
      const r = applyFriendAccept(getRows(), me, peerId);
      if (!r.ok) {
        return reply.status(404).send({ error: r.error });
      }
      persist();
      notifyFriendsChanged?.([me, peerId]);
      return { status: "friends" };
    },
  );

  app.post(
    "/api/v1/friends/cancel",
    {
      preHandler: requireAuth,
      schema: { body: postPeerBody },
    },
    async (
      req: { userId: string; body: { peerId: string } },
      reply: { status: (n: number) => { send: (b: unknown) => unknown } },
    ) => {
      const rawPeer = req.body.peerId.trim();
      const me = req.userId;
      const peerUser = resolveUserById(rawPeer);
      const peerId = peerUser?.id;
      if (!peerId) {
        return reply.status(400).send({ error: "peerId is required" });
      }
      const r = applyFriendCancel(getRows(), me, peerId);
      if (!r.ok) {
        return reply.status(404).send({ error: r.error });
      }
      persist();
      notifyFriendsChanged?.([me, peerId]);
      return { ok: true, status: "none" };
    },
  );
}
