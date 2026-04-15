// @ts-nocheck — полный сервер (раньше сборка расходилась со stub); друзья/био дополняем здесь.
import cors from "@fastify/cors";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import websocket from "@fastify/websocket";
import Fastify from "fastify";
import { signAccessToken, verifyAccessToken } from "./auth/jwt.js";
import { broadcastToUsers, registerUserSocket } from "./realtime.js";
import { sendVerificationCode, isSmsConfigured, checkBalance } from "./sms.js";
import { sendVerificationEmail, verifyConnection, getEmailStatus, isEmailConfigured } from "./email.js";
import { loadPersisted, schedulePersist, loadFriendships, getMessagesPerChatLimit, upsertDeviceToken, deleteDeviceToken } from "./persistState.js";
import {
    normalizeEmail,
    isValidUsername,
    usernameKey,
    normalizeProfileTheme,
} from "@messenger/shared";
import { registerFriendshipRoutes } from "./friendships/routes.js";
const app = Fastify({
    logger: true,
    /** data URL вложений; дефолт 1 MiB может быть впритык к лимиту сжатого JPEG */
    bodyLimit: 5 * 1024 * 1024
});
const port = Number(process.env.API_PORT ?? 3001);
/** По умолчанию только loopback — снаружи доступ через nginx. Docker: API_HOST=0.0.0.0 */
const host = process.env.API_HOST ?? "127.0.0.1";
const messages = [];
const users = new Map(); // phone -> user
const usersById = new Map(); // id -> user
const usersByUsername = new Map(); // username -> phone
/** Нормализованный email -> ключ phone в `users` (ускорение и согласованность с диском) */
const usersByEmail = new Map();
const verificationCodes = new Map(); // key(phone/email) -> { phone, code, expiresAt }
/**
 * Предыдущие коды (короткая история), чтобы убрать ложные "Invalid code" при повторной отправке письма
 * и гонках вкладок. Храним только живые коды и ограничиваем размер.
 */
const verificationCodesPrev = new Map(); // key -> [{ code, expiresAt }]
// Create test accounts (test1 - test10)
function createTestAccounts() {
    for (let i = 1; i <= 10; i++) {
        const username = `test${i}`;
        const phone = `+7999000000${i.toString().padStart(2, "0")}`;
        const email = `test${i}@example.com`;
        const user = {
            id: `test-${i}`,
            phone,
            email,
            firstName: `Тестовый${i}`,
            lastName: "Аккаунт",
            username,
            avatar: undefined,
            profileTheme: "nodum",
            lastSeenAt: new Date().toISOString(),
            createdAt: new Date().toISOString()
        };
        users.set(phone, user);
        usersById.set(user.id, user);
        usersByUsername.set(username.toLowerCase(), phone);
    }
}
// Initialize test data
createTestAccounts();
loadPersisted(users, usersById, usersByUsername, messages, app.log);
/** Заявки и дружба (пара requester → addressee). */
let friendshipState = loadFriendships(app.log);
function persistAll() {
    schedulePersist(users, messages, app.log, friendshipState);
}
function rebuildUsersByEmailIndex() {
    usersByEmail.clear();
    for (const [phone, user] of users) {
        const e = normalizeEmail(user.email);
        if (!e)
            continue;
        if (!usersByEmail.has(e)) {
            usersByEmail.set(e, phone);
        }
        else if (usersByEmail.get(e) !== phone) {
            app.log.warn(`[auth] пропуск дубля email в индексе: ${e} (уже ${usersByEmail.get(e)}, также ${phone})`);
        }
    }
}
rebuildUsersByEmailIndex();
// Log test accounts info
app.log.info(`Users in memory: ${users.size}, email index: ${usersByEmail.size}`);
// Generate random 6-digit code
function generateCode() {
    return Math.floor(100000 + Math.random() * 900000).toString();
}
function codeDigits(raw) {
    return String(raw ?? "").replace(/\D/g, "").slice(0, 6);
}
function prunePrevCodes(key) {
    const now = Date.now();
    const arr = (verificationCodesPrev.get(key) ?? []).filter((x) => x.expiresAt > now);
    if (arr.length > 0)
        verificationCodesPrev.set(key, arr.slice(-2));
    else
        verificationCodesPrev.delete(key);
}
function storeVerificationCode(key, code) {
    const now = Date.now();
    const expiresAt = now + 10 * 60 * 1000;
    const prev = verificationCodes.get(key);
    if (prev && prev.expiresAt > now && codeDigits(prev.code).length === 6) {
        const hist = verificationCodesPrev.get(key) ?? [];
        hist.push({ code: prev.code, expiresAt: prev.expiresAt });
        verificationCodesPrev.set(key, hist.slice(-2));
    }
    verificationCodes.set(key, { phone: key, code, expiresAt });
    prunePrevCodes(key);
    return expiresAt;
}
function isVerificationCodeValid(key, inputCode) {
    const now = Date.now();
    const needle = codeDigits(inputCode);
    if (needle.length !== 6)
        return false;
    const cur = verificationCodes.get(key);
    if (cur && cur.expiresAt > now && codeDigits(cur.code) === needle)
        return true;
    const hist = verificationCodesPrev.get(key) ?? [];
    return hist.some((x) => x.expiresAt > now && codeDigits(x.code) === needle);
}
function clearVerificationCodes(key) {
    verificationCodes.delete(key);
    verificationCodesPrev.delete(key);
}
// Generate unique ID
function generateId() {
    return crypto.randomUUID();
}
function findUserByEmail(emailNorm) {
    const phone = usersByEmail.get(emailNorm);
    if (phone) {
        const u = users.get(phone);
        if (u)
            return u;
    }
    for (const [phoneKey, user] of users.entries()) {
        if (normalizeEmail(user.email) === emailNorm) {
            /* Индекс usersByEmail мог рассинхрониться с диском — восстанавливаем. */
            usersByEmail.set(emailNorm, phoneKey);
            return user;
        }
    }
    return undefined;
}
/** Прод: CORS_ORIGIN=https://app.example.com или список через запятую. Пусто = отражать Origin (как раньше). */
const _corsOrigins = process.env.CORS_ORIGIN?.trim();
let corsOriginOpt = true;
if (_corsOrigins) {
    const list = _corsOrigins.split(",").map((s) => s.trim()).filter(Boolean);
    corsOriginOpt = list.length ? list : true;
}
await app.register(cors, { origin: corsOriginOpt });
await app.register(websocket);
await app.register(swagger, {
    openapi: {
        openapi: "3.0.3",
        info: {
            title: "Nodum Messenger API",
            description: "REST + WebSocket (`/api/v1/ws`). Защищённые методы требуют `Authorization: Bearer <JWT>`.",
            version: "1.0.0"
        },
        servers: [{ url: "/" }],
        components: {
            securitySchemes: {
                bearerAuth: {
                    type: "http",
                    scheme: "bearer",
                    bearerFormat: "JWT"
                }
            }
        }
    }
});
/** Не чаще чем раз в ~45 с на пользователя — обновляем «был в сети» и пишем в SQLite. */
const lastSeenThrottle = new Map();
function touchLastSeen(userId) {
    const u = usersById.get(userId);
    if (!u)
        return;
    const now = Date.now();
    const prev = lastSeenThrottle.get(userId) ?? 0;
    if (now - prev < 45000)
        return;
    lastSeenThrottle.set(userId, now);
    u.lastSeenAt = new Date().toISOString();
    persistAll();
}
function lastSeenPublicMs(u) {
    const parseIso = (iso) => {
        if (typeof iso !== "string" || !iso.trim())
            return null;
        const n = Date.parse(iso);
        return Number.isFinite(n) ? n : null;
    };
    const fromSeen = parseIso(u?.lastSeenAt);
    if (fromSeen != null)
        return fromSeen;
    return parseIso(u?.createdAt);
}
/**
 * Ответ клиенту: только явные поля. Иначе JSON.stringify опускает ключи со значением
 * `undefined` — после PATCH фронт делает setCurrentUser(u) и затирает profileTheme.
 */
function serializeAuthUser(u) {
    if (!u)
        return null;
    return {
        id: u.id,
        phone: u.phone,
        email: u.email,
        firstName: u.firstName,
        lastName: u.lastName,
        username: u.username,
        avatar: u.avatar,
        bio: u.bio,
        profileTheme: normalizeProfileTheme(u.profileTheme),
        createdAt: u.createdAt,
        lastSeenAt: lastSeenPublicMs(u),
    };
}
async function requireAuth(req, reply) {
    const h = req.headers.authorization;
    if (!h?.startsWith("Bearer ")) {
        return reply.status(401).send({ error: "Требуется авторизация" });
    }
    const token = h.slice("Bearer ".length).trim();
    const v = await verifyAccessToken(token);
    if (!v) {
        return reply.status(401).send({ error: "Недействительный или просроченный токен" });
    }
    req.userId = v.sub;
    touchLastSeen(v.sub);
}
function parseDmPeers(chatId) {
    if (!chatId.startsWith("dm:"))
        return null;
    const parts = chatId.slice(3).split(":");
    if (parts.length !== 2)
        return null;
    return [parts[0], parts[1]];
}
function userCanAccessChat(chatId, userId) {
    const dm = parseDmPeers(chatId);
    if (dm)
        return sameId(dm[0], userId) || sameId(dm[1], userId);
    return chatId === "general";
}
function messagePayload(m) {
    return {
        id: m.id,
        chatId: m.chatId,
        senderId: m.senderId,
        text: m.text,
        createdAt: m.createdAt,
        deliveredTo: m.deliveredTo ?? [],
        readBy: m.readBy ?? [],
        silent: Boolean(m.silent),
        scheduledFor: m.scheduledFor,
        dispatchedAt: m.dispatchedAt,
        deleteAt: m.deleteAt,
        ephemeralSeconds: typeof m.ephemeralSeconds === "number" ? m.ephemeralSeconds : undefined,
        replyToId: typeof m.replyToId === "string" && m.replyToId.trim() !== "" ? m.replyToId : undefined,
        editedAt: typeof m.editedAt === "string" && m.editedAt.trim() !== "" ? m.editedAt : undefined,
        image: typeof m.image === "string" && m.image.trim() !== "" ? m.image : undefined
    };
}
/** data URL JPEG/PNG/WebP/GIF, до ~600KB — как аватар. */
function normalizeMessageImage(raw, reply) {
    if (typeof raw !== "string") {
        reply.status(400).send({ error: "Некорректное изображение" });
        return { ok: false };
    }
    const t = raw.trim();
    if (t.length === 0) {
        return { ok: true, value: undefined };
    }
    if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(t)) {
        if (t.length > 600_000) {
            reply.status(400).send({ error: "Изображение слишком большое" });
            return { ok: false };
        }
        return { ok: true, value: t };
    }
    reply.status(400).send({ error: "Разрешены только изображения (JPEG, PNG, WebP, GIF)" });
    return { ok: false };
}
/** Сравнение id сообщений / пользователей (UUID с дефисами и без). */
function uuidKey(id) {
    if (typeof id !== "string")
        return "";
    return id.trim().replace(/-/g, "").toLowerCase();
}
function sameId(a, b) {
    if (typeof a !== "string" || typeof b !== "string")
        return false;
    const x = a.trim();
    const y = b.trim();
    if (x === y)
        return true;
    const kx = uuidKey(x);
    const ky = uuidKey(y);
    return kx.length === 32 && ky.length === 32 && kx === ky;
}
function findMessageById(messageId) {
    if (typeof messageId !== "string" || !messageId.trim())
        return undefined;
    const id = messageId.trim();
    const direct = messages.find((x) => x.id === id);
    if (direct)
        return direct;
    const key = uuidKey(id);
    if (key.length !== 32)
        return undefined;
    return messages.find((x) => uuidKey(x.id) === key);
}
function ensureEphemeralDeleteAt(m, nowMs = Date.now()) {
    if (m.deleteAt)
        return false;
    const ttl = Number(m.ephemeralSeconds);
    if (!Number.isFinite(ttl) || ttl <= 0)
        return false;
    const readBy = Array.isArray(m.readBy) ? m.readBy : [];
    const wasReadByOther = readBy.some((id) => String(id).trim().toLowerCase() !== String(m.senderId ?? "").trim().toLowerCase());
    if (!wasReadByOther)
        return false;
    m.deleteAt = new Date(nowMs + Math.floor(ttl) * 1000).toISOString();
    return true;
}
function isDispatchedMessage(m) {
    if (m.deleteAt && Date.parse(m.deleteAt) <= Date.now())
        return false;
    if (m.dispatchedAt)
        return true;
    if (!m.scheduledFor)
        return true;
    return Date.parse(m.scheduledFor) <= Date.now();
}
/** Пользователь по id как в `usersById` (устраняет рассинхрон дефисов в UUID между клиентом и БД). */
function resolveUserById(raw) {
    if (typeof raw !== "string")
        return undefined;
    const trimmed = raw.trim();
    if (!trimmed)
        return undefined;
    const direct = usersById.get(trimmed);
    if (direct)
        return direct;
    const compact = trimmed.replace(/-/g, "").toLowerCase();
    for (const u of usersById.values()) {
        if (u.id.replace(/-/g, "").toLowerCase() === compact)
            return u;
    }
    return undefined;
}
/** Сообщения ЛС, где участник или отправитель удалён из users — убираем из памяти и с диска. */
function purgeDmMessagesWithDeletedUsers() {
    let removed = 0;
    for (let i = messages.length - 1; i >= 0; i--) {
        const m = messages[i];
        if (!resolveUserById(m.senderId)) {
            messages.splice(i, 1);
            removed++;
            continue;
        }
        const dm = parseDmPeers(m.chatId);
        if (dm) {
            if (!resolveUserById(dm[0]) || !resolveUserById(dm[1])) {
                messages.splice(i, 1);
                removed++;
            }
        }
    }
    if (removed > 0) {
        app.log.info(`[messages] удалено сообщений с недействительными участниками: ${removed}`);
        persistAll();
    }
}
/** Заявки/дружба, где requester или addressee больше нет в users. */
function purgeFriendshipsWithDeletedUsers() {
    const ok = (id) => !!resolveUserById(id);
    const next = friendshipState.filter((f) => ok(f.requesterId) && ok(f.addresseeId));
    if (next.length !== friendshipState.length) {
        const n = friendshipState.length - next.length;
        friendshipState.length = 0;
        friendshipState.push(...next);
        app.log.info(`[friends] удалено записей с недействительными пользователями: ${n}`);
        persistAll();
    }
}
purgeDmMessagesWithDeletedUsers();
purgeFriendshipsWithDeletedUsers();

/** Планировщик: выпускает отложенные сообщения и удаляет одноразовые после чтения. */
setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const m of messages) {
        if (ensureEphemeralDeleteAt(m, now)) {
            changed = true;
        }
        if (!m.dispatchedAt && m.scheduledFor && Date.parse(m.scheduledFor) <= now) {
            m.dispatchedAt = new Date(now).toISOString();
            changed = true;
            const dm = parseDmPeers(m.chatId);
            if (dm) {
                broadcastToUsers([dm[0], dm[1]], {
                    type: "message.created",
                    chatId: m.chatId,
                    message: messagePayload(m)
                });
            }
        }
    }
    const toDelete = [];
    for (const m of messages) {
        if (!m.deleteAt)
            continue;
        if (Date.parse(m.deleteAt) > now)
            continue;
        toDelete.push({ id: m.id, chatId: m.chatId });
    }
    if (toDelete.length > 0) {
        for (const d of toDelete) {
            const idx = messages.findIndex((x) => x.id === d.id);
            if (idx >= 0)
                messages.splice(idx, 1);
            const dm = parseDmPeers(d.chatId);
            if (dm) {
                broadcastToUsers([dm[0], dm[1]], {
                    type: "message.deleted",
                    chatId: d.chatId,
                    messageId: d.id
                });
            }
            changed = true;
        }
    }
    if (changed)
        persistAll();
}, 1000);

// Health check
app.get("/health", async () => ({ status: "ok", service: "api" }));
/** Публичная метка сборки: проверка, что запросы доходят до актуального Node (не статика/nginx 404). */
app.get("/api/v1/meta", async () => ({
    ok: true,
    friends: true,
    wsPath: "/api/v1/ws"
}));
function markDeliveredForReader(chatId, readerId) {
    let changed = false;
    for (const m of messages) {
        if (m.chatId !== chatId)
            continue;
        if (!isDispatchedMessage(m))
            continue;
        if (m.senderId === readerId)
            continue;
        const prev = m.deliveredTo ?? [];
        if (prev.includes(readerId))
            continue;
        m.deliveredTo = [...prev, readerId];
        changed = true;
    }
    if (changed) {
        persistAll();
    }
}
function readReceiptHasId(ids, needle) {
    const n = needle.trim().toLowerCase();
    if (n.length === 0)
        return false;
    return (ids ?? []).some((id) => id.trim().toLowerCase() === n);
}
function markReadForReader(chatId, readerId) {
    const rid = readerId.trim();
    if (rid.length === 0)
        return;
    let changed = false;
    for (const m of messages) {
        if (m.chatId !== chatId)
            continue;
        if (!isDispatchedMessage(m))
            continue;
        const sid = (m.senderId ?? '').trim();
        if (sid.toLowerCase() === rid.toLowerCase())
            continue;
        const prev = m.readBy ?? [];
        if (readReceiptHasId(prev, rid))
            continue;
        m.readBy = [...prev, rid];
        if (!m.deleteAt && typeof m.ephemeralSeconds === "number" && m.ephemeralSeconds > 0) {
            m.deleteAt = new Date(Date.now() + m.ephemeralSeconds * 1000).toISOString();
        }
        changed = true;
    }
    if (changed) {
        persistAll();
    }
}
function listMessagesForChat(chatId) {
    let list = messages;
    let changed = false;
    const now = Date.now();
    for (const m of messages) {
        if (ensureEphemeralDeleteAt(m, now))
            changed = true;
    }
    if (changed)
        persistAll();
    if (chatId) {
        list = messages.filter((m) => m.chatId === chatId && isDispatchedMessage(m));
    }
    const sorted = [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const cap = getMessagesPerChatLimit();
    return sorted.slice(-cap);
}
function queryFlagTrue(v) {
    if (Array.isArray(v))
        return v.some((x) => queryFlagTrue(x));
    if (v == null || v === "")
        return false;
    const x = v.trim().toLowerCase();
    return x === "1" || x === "true" || x === "yes";
}
// Messages: chatId = dm:<sorted user ids>, reader из JWT (не из query).
// ackRead=1 — как POST /messages/read для текущего пользователя.
app.get("/api/v1/messages", { preHandler: requireAuth }, async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const chatId = req.query.chatId?.trim();
    if (!chatId) {
        return reply.status(400).send({ error: "chatId is required" });
    }
    const readerId = req.userId;
    if (!userCanAccessChat(chatId, readerId)) {
        return reply.status(403).send({ error: "Нет доступа к этому чату" });
    }
    const ackReadRaw = req.query.ackRead;
    markDeliveredForReader(chatId, readerId);
    if (queryFlagTrue(ackReadRaw)) {
        markReadForReader(chatId, readerId);
    }
    const sorted = listMessagesForChat(chatId);
    return { items: sorted.map(messagePayload) };
});
/** Собеседники с перепиской — userId берётся из JWT. */
app.get("/api/v1/messages/peers", { preHandler: requireAuth }, async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const userId = req.userId;
    const peers = new Set();
    const prefix = "dm:";
    for (const m of messages) {
        if (!m.chatId.startsWith(prefix))
            continue;
        const parts = m.chatId.slice(prefix.length).split(":");
        if (parts.length !== 2)
            continue;
        const [a, b] = parts;
        if (a === userId) {
            if (resolveUserById(b))
                peers.add(b);
        }
        else if (b === userId) {
            if (resolveUserById(a))
                peers.add(a);
        }
    }
    return { peerIds: [...peers] };
});
app.post("/api/v1/messages", { preHandler: requireAuth }, async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const chatId = (req.body.chatId ?? "general").trim();
    const text = (req.body.text ?? "").trim();
    const imageRaw = typeof req.body?.image === "string" ? req.body.image.trim() : "";
    let image = undefined;
    if (imageRaw) {
        const imgNorm = normalizeMessageImage(imageRaw, reply);
        if (!imgNorm.ok)
            return;
        image = imgNorm.value;
    }
    const silent = req.body?.silent === true;
    const sendAtRaw = typeof req.body?.sendAt === "string" ? req.body.sendAt.trim() : "";
    const sendAtTs = sendAtRaw ? Date.parse(sendAtRaw) : NaN;
    const isScheduled = Number.isFinite(sendAtTs) && sendAtTs > Date.now() + 1500;
    const ephemeralSecondsRaw = Number(req.body?.ephemeralSeconds ?? 0);
    const ephemeralSeconds = Number.isFinite(ephemeralSecondsRaw) && ephemeralSecondsRaw > 0
        ? Math.min(60 * 60 * 24, Math.floor(ephemeralSecondsRaw))
        : undefined;
    const senderId = req.userId;
    if (!text && !image) {
        return reply.status(400).send({ error: "Нужен текст или изображение" });
    }
    const sender = usersById.get(senderId);
    if (!sender) {
        return reply.status(403).send({
            error: "Профиль отправителя не найден на сервере. Выйдите и войдите снова."
        });
    }
    if (!userCanAccessChat(chatId, senderId)) {
        return reply.status(403).send({ error: "Нет доступа к этому чату" });
    }
    const replyToRaw = typeof req.body?.replyToMessageId === "string" ? req.body.replyToMessageId.trim() : "";
    let replyToId = undefined;
    if (replyToRaw) {
        const target = findMessageById(replyToRaw);
        if (!target || target.chatId !== chatId || !isDispatchedMessage(target)) {
            return reply.status(400).send({ error: "Некорректная ссылка на сообщение" });
        }
        replyToId = target.id;
    }
    const item = {
        id: generateId(),
        chatId,
        senderId,
        text,
        createdAt: isScheduled ? new Date(sendAtTs).toISOString() : new Date().toISOString(),
        deliveredTo: [],
        readBy: [],
        silent,
        scheduledFor: isScheduled ? new Date(sendAtTs).toISOString() : undefined,
        dispatchedAt: isScheduled ? undefined : new Date().toISOString(),
        deleteAt: undefined,
        ephemeralSeconds,
        replyToId,
        image
    };
    messages.push(item);
    persistAll();
    const dm = parseDmPeers(chatId);
    if (dm && !isScheduled) {
        broadcastToUsers([dm[0], dm[1]], {
            type: "message.created",
            chatId,
            message: messagePayload(item)
        });
    }
    return reply.status(201).send(item);
});
app.patch("/api/v1/messages/:messageId", { preHandler: requireAuth }, async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const messageId = (req.params?.messageId ?? "").trim();
    const text = (req.body?.text ?? "").trim();
    const userId = req.userId;
    if (!messageId || !text) {
        return reply.status(400).send({ error: "messageId and text are required" });
    }
    const m = findMessageById(messageId);
    if (!m) {
        return reply.status(404).send({ error: "Сообщение не найдено" });
    }
    if (!sameId(m.senderId, userId)) {
        return reply.status(403).send({ error: "Можно редактировать только свои сообщения" });
    }
    if (!userCanAccessChat(m.chatId, userId)) {
        return reply.status(403).send({ error: "Нет доступа к этому чату" });
    }
    m.text = text;
    m.editedAt = new Date().toISOString();
    persistAll();
    const dm = parseDmPeers(m.chatId);
    if (dm) {
        broadcastToUsers([dm[0], dm[1]], {
            type: "message.updated",
            chatId: m.chatId,
            message: messagePayload(m)
        });
    }
    return messagePayload(m);
});
app.delete("/api/v1/messages/:messageId", { preHandler: requireAuth }, async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const messageId = (req.params?.messageId ?? "").trim();
    const userId = req.userId;
    if (!messageId) {
        return reply.status(400).send({ error: "messageId is required" });
    }
    const idx = messages.findIndex((x) => sameId(x.id, messageId));
    if (idx < 0) {
        return reply.status(404).send({ error: "Сообщение не найдено" });
    }
    const m = messages[idx];
    if (!sameId(m.senderId, userId)) {
        return reply.status(403).send({ error: "Можно удалять только свои сообщения" });
    }
    if (!userCanAccessChat(m.chatId, userId)) {
        return reply.status(403).send({ error: "Нет доступа к этому чату" });
    }
    const chatId = m.chatId;
    const canonicalId = m.id;
    messages.splice(idx, 1);
    persistAll();
    const dm = parseDmPeers(chatId);
    if (dm) {
        broadcastToUsers([dm[0], dm[1]], {
            type: "message.deleted",
            chatId,
            messageId: canonicalId
        });
    }
    return { ok: true };
});
/** Прочитано: текущий пользователь из JWT. */
app.post("/api/v1/messages/read", { preHandler: requireAuth }, async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const chatId = req.body.chatId?.trim();
    const readerId = req.userId;
    if (!chatId) {
        return reply.status(400).send({ error: "chatId is required" });
    }
    if (!userCanAccessChat(chatId, readerId)) {
        return reply.status(403).send({ error: "Нет доступа к этому чату" });
    }
    const reader = usersById.get(readerId);
    if (!reader) {
        return reply.status(403).send({
            error: "Профиль не найден на сервере. Выйдите и войдите снова."
        });
    }
    markReadForReader(chatId, readerId);
    const sorted = listMessagesForChat(chatId);
    return { items: sorted.map(messagePayload) };
});
/** Удалить всю переписку в ЛС с указанным peer с сервера (для обоих участников). */
app.post("/api/v1/messages/chat/purge", { preHandler: requireAuth }, async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const peerId = (req.body?.peerId ?? "").trim();
    const me = req.userId;
    if (!peerId) {
        return reply.status(400).send({ error: "peerId is required" });
    }
    if (!resolveUserById(peerId)) {
        return reply.status(404).send({ error: "Пользователь не найден" });
    }
    const chatId = `dm:${[me, peerId].sort().join(":")}`;
    if (!userCanAccessChat(chatId, me)) {
        return reply.status(403).send({ error: "Нет доступа к этому чату" });
    }
    let removed = 0;
    for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i].chatId === chatId) {
            messages.splice(i, 1);
            removed++;
        }
    }
    persistAll();
    broadcastToUsers([me, peerId], { type: "chat.cleared", chatId });
    return { ok: true, removed };
});
// Auth endpoints
// Step 1: Send verification code to phone (SMS)
app.post("/api/v1/auth/phone", async (req, reply) => {
    const phone = req.body.phone?.trim();
    if (!phone || !/^\+?[1-9]\d{10,14}$/.test(phone)) {
        return reply.status(400).send({ error: "Invalid phone number" });
    }
    // Generate and store verification code
    const code = generateCode();
    storeVerificationCode(phone, code);
    // Send SMS via SMS.ru
    const smsResult = await sendVerificationCode(phone, code);
    if (!smsResult.success) {
        // If SMS failed but we have API credentials, return error
        if (isSmsConfigured()) {
            app.log.error(`SMS send failed: ${smsResult.error}`);
            return reply.status(502).send({
                error: "Failed to send SMS",
                details: smsResult.error
            });
        }
        // If no SMS configured (development), just log
        app.log.info(`[DEV MODE] Verification code for ${phone}: ${code}`);
    }
    return {
        success: true,
        message: "Verification code sent",
        // Only include code in development mode without SMS configured
        ...(!isSmsConfigured() && process.env.NODE_ENV !== "production" && { code })
    };
});
// Step 1b: Вход по email (существующий — JWT) или код на почту для нового аккаунта
app.post("/api/v1/auth/email", async (req, reply) => {
    try {
        const email = normalizeEmail(req.body.email);
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return reply.status(400).send({ error: "Invalid email address" });
        }
        const existing = findUserByEmail(email);
        if (existing) {
            /** Dev: мгновенный JWT без почты. Прод: код на email (как у новых) — подтверждение владения ящиком. */
            if (process.env.EMAIL_SKIP_NEW_USER_VERIFICATION === "true") {
                let accessToken;
                try {
                    accessToken = await signAccessToken(existing.id);
                }
                catch (e) {
                    app.log.error(e);
                    return reply.status(500).send({ error: "Не удалось выдать токен входа. Проверьте API_JWT_SECRET." });
                }
                if (!accessToken) {
                    return reply.status(500).send({ error: "Пустой токен входа" });
                }
                touchLastSeen(existing.id);
                return reply.send({
                    success: true,
                    email,
                    accountExists: true,
                    user: serializeAuthUser(existing),
                    accessToken,
                    session: { accessToken, tokenType: "Bearer" },
                    tokenType: "Bearer"
                });
            }
            if (!isEmailConfigured()) {
                return reply.status(503).send({
                    error: "Вход по email: настройте SMTP (SMTP_USER, SMTP_PASS, SMTP_HOST) или включите EMAIL_SKIP_NEW_USER_VERIFICATION только для разработки."
                });
            }
            const code = generateCode();
            const expiresAt = storeVerificationCode(email, code);
            const sendResult = await sendVerificationEmail(email, code);
            if (!sendResult.success) {
                clearVerificationCodes(email);
                app.log.error(`[auth/email] login code send failed: ${sendResult.error}`);
                return reply.status(502).send({
                    error: "Не удалось отправить письмо с кодом входа",
                    details: sendResult.error ?? "unknown"
                });
            }
            app.log.info(`[auth/email] login verification code sent to ${email}`);
            broadcastToUsers([existing.id], {
                type: "assistant.verification_code",
                email,
                code,
                expiresAt: new Date(expiresAt).toISOString()
            });
            return reply.send({
                success: true,
                email,
                accountExists: true,
                codeSent: true
            });
        }
        /** Локальная разработка без SMTP: как раньше — сразу шаг профиля без письма */
        if (process.env.EMAIL_SKIP_NEW_USER_VERIFICATION === "true") {
            return reply.send({
                success: true,
                email,
                accountExists: false,
                codeSent: false
            });
        }
        if (!isEmailConfigured()) {
            return reply.status(503).send({
                error: "Регистрация по почте: SMTP не настроен. Задайте SMTP_USER, SMTP_PASS и SMTP_HOST в .env API либо EMAIL_SKIP_NEW_USER_VERIFICATION=true только для разработки."
            });
        }
        const code = generateCode();
        storeVerificationCode(email, code);
        const sendResult = await sendVerificationEmail(email, code);
        if (!sendResult.success) {
            clearVerificationCodes(email);
            app.log.error(`[auth/email] send failed: ${sendResult.error}`);
            return reply.status(502).send({
                error: "Не удалось отправить письмо с кодом",
                details: sendResult.error ?? "unknown"
            });
        }
        app.log.info(`[auth/email] verification code sent to ${email}`);
        return reply.send({
            success: true,
            email,
            accountExists: false,
            codeSent: true
        });
    }
    catch (e) {
        app.log.error(e);
        return reply.status(500).send({ error: "auth/email failed" });
    }
});
// Step 2: Verify code (supports both phone and email)
app.post("/api/v1/auth/verify", async (req, reply) => {
    const phone = req.body.phone?.trim();
    const email = normalizeEmail(req.body.email);
    const code = req.body.code?.trim();
    if ((!phone && !email) || !code) {
        return reply
            .status(400)
            .send({ error: "Phone/email and code are required" });
    }
    const key = phone || email || "";
    if (!isVerificationCodeValid(key, code)) {
        return reply.status(400).send({ error: "Invalid or expired code" });
    }
    // Check if user exists by phone or email
    let existingUser;
    if (phone) {
        existingUser = users.get(phone);
    }
    // Also check by email if provided (без учёта регистра в сохранённой записи)
    if (!existingUser && email) {
        existingUser = findUserByEmail(email);
    }
    if (existingUser) {
        clearVerificationCodes(key);
        touchLastSeen(existingUser.id);
        const accessToken = await signAccessToken(existingUser.id);
        return {
            exists: true,
            user: serializeAuthUser(existingUser),
            accessToken,
            tokenType: "Bearer"
        };
    }
    // New user - need to complete registration
    return {
        exists: false,
        phone,
        email
    };
});
// Step 3: Register new user
app.post("/api/v1/auth/register", async (req, reply) => {
    const { phone, email, code, firstName, lastName, username, avatar } = req.body;
    const phoneTrim = phone?.trim();
    const emailNorm = normalizeEmail(email);
    const codeTrim = code?.trim();
    /** Только dev: регистрация по email без кода (когда нет SMTP). В проде код обязателен. */
    const skipEmailCode = Boolean(process.env.EMAIL_SKIP_NEW_USER_VERIFICATION === "true" &&
        emailNorm &&
        !phoneTrim &&
        !codeTrim);
    if ((!phoneTrim && !emailNorm) || !firstName || !username) {
        return reply.status(400).send({
            error: "Phone or email, firstName, and username are required"
        });
    }
    if (!skipEmailCode) {
        if (!codeTrim) {
            return reply.status(400).send({ error: "Verification code is required" });
        }
        const key = phoneTrim || emailNorm || "";
        if (!isVerificationCodeValid(key, codeTrim)) {
            return reply.status(400).send({ error: "Неверный или просроченный код" });
        }
    }
    const key = phoneTrim || emailNorm || "";
    // Check if phone already registered
    if (phoneTrim && users.has(phoneTrim)) {
        return reply.status(409).send({ error: "Phone number already registered" });
    }
    // Check if email already registered
    if (emailNorm && findUserByEmail(emailNorm)) {
        return reply.status(409).send({ error: "Email already registered" });
    }
    const usernameRaw = (username ?? "").trim();
    if (!isValidUsername(usernameRaw)) {
        return reply.status(400).send({
            error: "Логин: 5–32 символа, латиница (A–Z, a–z), цифры и знаки . _ -"
        });
    }
    const ukey = usernameKey(usernameRaw);
    if (usersByUsername.has(ukey)) {
        return reply.status(409).send({ error: "Username is already taken" });
    }
    // Generate phone from email if not provided (for users who register via email)
    const userPhone = phoneTrim || `email_${generateId().slice(0, 8)}`;
    // Create user
    const user = {
        id: generateId(),
        phone: userPhone,
        email: emailNorm || undefined,
        firstName: firstName.trim(),
        lastName: lastName?.trim() || undefined,
        username: usernameRaw,
        avatar: avatar || undefined,
        profileTheme: "nodum",
        lastSeenAt: new Date().toISOString(),
        createdAt: new Date().toISOString()
    };
    // Store user
    users.set(userPhone, user);
    usersById.set(user.id, user);
    usersByUsername.set(ukey, userPhone);
    if (emailNorm) {
        usersByEmail.set(emailNorm, userPhone);
    }
    if (!skipEmailCode) {
        clearVerificationCodes(key);
    }
    persistAll();
    app.log.info(`New user registered: ${usernameRaw} (${emailNorm || phoneTrim || "no-contact"})`);
    const accessToken = await signAccessToken(user.id);
    return reply.status(201).send({
        user: serializeAuthUser(user),
        accessToken,
        tokenType: "Bearer"
    });
});
/** Текущий пользователь по JWT (раньше: query phone — убрано). */
app.get("/api/v1/auth/me", { preHandler: requireAuth }, async (req, reply) => {
    const u = usersById.get(req.userId);
    if (!u) {
        return reply.status(404).send({ error: "User not found" });
    }
    return serializeAuthUser(u);
});
function normalizeAvatarPatch(raw, reply) {
    if (raw === null || raw === "") {
        return { ok: true, value: undefined };
    }
    if (typeof raw !== "string") {
        reply.status(400).send({ error: "Некорректный формат аватара" });
        return { ok: false };
    }
    const t = raw.trim();
    if (t.length === 0) {
        return { ok: true, value: undefined };
    }
    if (/^https?:\/\//i.test(t)) {
        if (t.length > 2048) {
            reply.status(400).send({ error: "Ссылка на аватар слишком длинная" });
            return { ok: false };
        }
        return { ok: true, value: t };
    }
    if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(t)) {
        if (t.length > 600_000) {
            reply.status(400).send({ error: "Изображение слишком большое" });
            return { ok: false };
        }
        return { ok: true, value: t };
    }
    reply.status(400).send({
        error: "Аватар: укажите URL (https://…) или загрузите фото через приложение",
    });
    return { ok: false };
}
app.patch("/api/v1/auth/me", { preHandler: requireAuth }, async (req, reply) => {
    const u = usersById.get(req.userId);
    if (!u) {
        return reply.status(404).send({ error: "User not found" });
    }
    let changed = false;
    const body = req.body ?? {};
    if (body.bio !== undefined) {
        const s = typeof body.bio === "string" ? body.bio.trim().slice(0, 500) : "";
        u.bio = s || undefined;
        changed = true;
    }
    if (Object.prototype.hasOwnProperty.call(body, "avatar")) {
        const norm = normalizeAvatarPatch(body.avatar, reply);
        if (!norm.ok)
            return;
        u.avatar = norm.value;
        changed = true;
    }
    if (body.firstName !== undefined) {
        const s = typeof body.firstName === "string" ? body.firstName.trim() : "";
        if (!s) {
            return reply.status(400).send({ error: "Укажите имя" });
        }
        if (s.length > 80) {
            return reply.status(400).send({ error: "Имя слишком длинное" });
        }
        u.firstName = s;
        changed = true;
    }
    if (body.lastName !== undefined) {
        const s = typeof body.lastName === "string" ? body.lastName.trim().slice(0, 80) : "";
        u.lastName = s || undefined;
        changed = true;
    }
    if (body.username !== undefined) {
        const raw = typeof body.username === "string" ? body.username.trim() : "";
        if (!isValidUsername(raw)) {
            return reply.status(400).send({
                error: "Логин: 5–32 символа, латиница (A–Z, a–z), цифры и знаки . _ -",
            });
        }
        const newKey = usernameKey(raw);
        const oldKey = usernameKey(u.username);
        if (oldKey !== newKey) {
            const takenBy = usersByUsername.get(newKey);
            if (takenBy && takenBy !== u.phone) {
                return reply.status(409).send({ error: "Этот логин уже занят" });
            }
            usersByUsername.delete(oldKey);
            usersByUsername.set(newKey, u.phone);
        }
        u.username = raw;
        changed = true;
    }
    if (body.profileTheme !== undefined) {
        u.profileTheme = normalizeProfileTheme(body.profileTheme);
        changed = true;
    }
    if (changed)
        persistAll();
    return serializeAuthUser(u);
});
/** Регистрация push-токена (FCM / APNs / Web Push) для будущей рассылки из worker. */
app.post("/api/v1/devices", { preHandler: requireAuth }, async (req, reply) => {
    const token = req.body.token?.trim();
    const platform = (req.body.platform ?? "unknown").trim().slice(0, 48);
    if (!token) {
        return reply.status(400).send({ error: "token is required" });
    }
    upsertDeviceToken(req.userId, token, platform, app.log);
    return { ok: true };
});
app.delete("/api/v1/devices", { preHandler: requireAuth }, async (req, reply) => {
    const token = req.body.token?.trim();
    if (!token) {
        return reply.status(400).send({ error: "token is required" });
    }
    deleteDeviceToken(req.userId, token, app.log);
    return { ok: true };
});
// Check if username is available (для регистрации и смены логина; exceptUserId — текущий пользователь)
app.get("/api/v1/auth/check-username", async (req, reply) => {
    const username = req.query.username?.toLowerCase().trim();
    if (!username) {
        return reply.status(400).send({ error: "Username is required" });
    }
    const phone = usersByUsername.get(username);
    if (!phone) {
        return { username, available: true };
    }
    const exceptRaw = req.query.exceptUserId;
    const exceptId =
        typeof exceptRaw === "string" ? exceptRaw.trim() : "";
    if (exceptId) {
        const ex = usersById.get(exceptId);
        if (ex && ex.phone === phone) {
            return { username, available: true };
        }
    }
    return { username, available: false };
});
// User search (@name, id, имя). Короткие запросы разрешены для @ и UUID.
app.get("/api/v1/users/search", async (req, reply) => {
    const raw = req.query.q?.trim() ?? "";
    if (!raw) {
        return reply.status(400).send({ error: "Query is required" });
    }
    const query = raw.toLowerCase();
    const queryPlain = raw.replace(/^@/, "").toLowerCase();
    const looksLikeId = /^[0-9a-f-]{8,}$/i.test(raw.replace(/^@/, "")) || raw.length >= 8;
    const minLen = query.startsWith("@")
        ? 2
        : looksLikeId
            ? 4
            : 2;
    if (raw.replace(/^@/, "").length < minLen) {
        return reply
            .status(400)
            .send({ error: `Введите минимум ${minLen} символов` });
    }
    const idCompact = (s) => s.replace(/-/g, "").toLowerCase();
    const qId = idCompact(queryPlain);
    const results = [];
    const seen = new Set();
    for (const user of users.values()) {
        if (results.length >= 20)
            break;
        if (seen.has(user.id))
            continue;
        const match = user.username.toLowerCase().includes(queryPlain) ||
            user.firstName.toLowerCase().includes(queryPlain) ||
            (user.lastName?.toLowerCase().includes(queryPlain) ?? false) ||
            user.phone.includes(raw) ||
            (user.email?.toLowerCase().includes(queryPlain) ?? false) ||
            user.id.toLowerCase().includes(queryPlain) ||
            idCompact(user.id).includes(qId);
        if (match) {
            results.push(user);
            seen.add(user.id);
        }
    }
    const publicResults = results.map((user) => ({
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        avatar: user.avatar,
        profileTheme: normalizeProfileTheme(user.profileTheme),
        lastSeenAt: lastSeenPublicMs(user),
    }));
    return { users: publicResults };
});
// Публичный профиль по id (не путать с /users/:username)
app.get("/api/v1/user/profile", async (req, reply) => {
    const id = req.query.id?.trim();
    if (!id) {
        return reply.status(400).send({ error: "id is required" });
    }
    const user = resolveUserById(id);
    if (!user) {
        return reply.status(404).send({ error: "User not found" });
    }
    return {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        avatar: user.avatar,
        bio: user.bio ?? undefined,
        profileTheme: normalizeProfileTheme(user.profileTheme),
        lastSeenAt: lastSeenPublicMs(user),
    };
});
// Get user by username (public profile)
app.get("/api/v1/users/:username", async (req, reply) => {
    const username = req.params.username.toLowerCase();
    const phone = usersByUsername.get(username);
    if (!phone) {
        return reply.status(404).send({ error: "User not found" });
    }
    const user = users.get(phone);
    if (!user) {
        return reply.status(404).send({ error: "User not found" });
    }
    // Return public info only
    return {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        avatar: user.avatar,
        bio: user.bio ?? undefined,
        profileTheme: normalizeProfileTheme(user.profileTheme),
        lastSeenAt: lastSeenPublicMs(user),
    };
});

registerFriendshipRoutes(app, {
    requireAuth,
    getRows: () => friendshipState,
    persist: persistAll,
    resolveUserById: (id) => {
        const u = resolveUserById(id);
        if (!u)
            return undefined;
        return {
            id: u.id,
            firstName: u.firstName,
            lastName: u.lastName,
            username: u.username,
            avatar: u.avatar,
            profileTheme: normalizeProfileTheme(u.profileTheme),
        };
    },
    notifyFriendsChanged: (userIds) => {
        broadcastToUsers(userIds, { type: "friends.updated" });
    },
});

// SMS and Email status endpoint (admin)
app.get("/api/v1/admin/status", async () => {
    const balance = await checkBalance();
    const emailStatus = getEmailStatus();
    return {
        sms: {
            configured: isSmsConfigured(),
            balance: balance,
            sender: process.env.SMSRU_SENDER || null
        },
        email: {
            configured: emailStatus.configured,
            provider: emailStatus.provider,
            from: emailStatus.from,
            host: emailStatus.host,
            port: emailStatus.port,
            secure: emailStatus.secure
        }
    };
});
// Test email endpoint (admin)
app.post("/api/v1/admin/test-email", async (req, reply) => {
    const email = req.body.email?.trim();
    if (!email) {
        return reply.status(400).send({ error: "Email is required" });
    }
    if (!(await verifyConnection())) {
        return reply.status(503).send({
            error: "Email service not configured",
            hint: "Проверьте SMTP_USER, SMTP_PASS, SMTP_HOST, SMTP_PORT и SMTP_SECURE (Timeweb: smtp.timeweb.ru, 587+STARTTLS или 465+SSL)."
        });
    }
    const code = generateCode();
    const result = await sendVerificationEmail(email, code, "Тест");
    if (!result.success) {
        return reply.status(502).send({
            error: "Failed to send email",
            details: result.error
        });
    }
    const payload = {
        success: true,
        message: "Test email sent",
        messageId: result.messageId
    };
    if (process.env.NODE_ENV !== "production") {
        payload.code = code;
    }
    return payload;
});
/** WebSocket: `ws://host/api/v1/ws?token=<JWT>`. События `message.created` по ЛС. */
app.get("/api/v1/ws", { websocket: true }, (socket, req) => {
    const token = req.query.token?.trim();
    if (!token) {
        socket.close(1008, "token required");
        return;
    }
    void (async () => {
        const v = await verifyAccessToken(token);
        if (!v) {
            socket.close(1008, "invalid token");
            return;
        }
        const resolved = resolveUserById(v.sub);
        if (!resolved) {
            socket.close(1008, "user not found");
            return;
        }
        /** Канонический id как в usersById / дружбе — иначе broadcast не находит сокет. */
        const off = registerUserSocket(resolved.id, socket);
        socket.on("close", off);
        socket.on("error", off);
        try {
            socket.send(JSON.stringify({ type: "ping" }));
        }
        catch {
            /* ignore */
        }
    })();
});
await app.register(swaggerUi, {
    routePrefix: "/docs",
    uiConfig: { docExpansion: "list", deepLinking: true }
});
{
    const es = getEmailStatus();
    const skip = process.env.EMAIL_SKIP_NEW_USER_VERIFICATION === "true";
    app.log.info(
        `[email] smtp configured=${es.configured} host=${es.host || "—"} port=${es.port || "—"} secure=${es.secure} EMAIL_SKIP_NEW_USER_VERIFICATION=${skip}`,
    );
}
app.listen({ port, host }).catch((err) => {
    app.log.error(err);
    process.exit(1);
});
