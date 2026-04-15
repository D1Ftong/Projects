import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { normalizeEmail } from "./emailNormalize.js";
import { usernameKey } from "@messenger/shared";

/** Каталог данных: задайте API_DATA_DIR на диск/том хостинга (например смонтированные 30 ГБ). */
const dataDir = process.env.API_DATA_DIR
  ? path.resolve(process.env.API_DATA_DIR)
  : path.join(process.cwd(), "data");
const dbPath = path.join(dataDir, "messenger.db");
const legacyJson = path.join(dataDir, "messenger-state.json");

let db: Database.Database | null = null;

export type PersistUser = {
  id: string;
  phone: string;
  email?: string;
  firstName: string;
  lastName?: string;
  username: string;
  avatar?: string;
  /** О себе (публично в карточке профиля). */
  bio?: string;
  /** Тема карточки профиля (видна всем). */
  profileTheme?: string;
  /** ISO-время последней активности (запросы с JWT и т.п.). */
  lastSeenAt?: string;
  createdAt: string;
};

export type PersistFriendship = {
  requesterId: string;
  addresseeId: string;
  status: "pending" | "accepted";
  createdAt: string;
};

export type PersistMessage = {
  id: string;
  chatId: string;
  senderId: string;
  text: string;
  createdAt: string;
  deliveredTo?: string[];
  readBy?: string[];
  silent?: boolean;
  scheduledFor?: string;
  dispatchedAt?: string;
  deleteAt?: string;
  ephemeralSeconds?: number;
  /** id сообщения в том же чате, на которое отвечают */
  replyToId?: string;
  /** ISO время последнего редактирования */
  editedAt?: string;
  /** data URL изображения (как аватар), опционально */
  image?: string;
};

function openDb(log: { info: (msg: string) => void }): Database.Database {
  if (db) return db;
  fs.mkdirSync(dataDir, { recursive: true });
  db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      phone TEXT PRIMARY KEY NOT NULL,
      id TEXT NOT NULL UNIQUE,
      email TEXT,
      first_name TEXT NOT NULL,
      last_name TEXT,
      username TEXT NOT NULL UNIQUE,
      avatar TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY NOT NULL,
      chat_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      silent INTEGER NOT NULL DEFAULT 0,
      scheduled_for TEXT,
      dispatched_at TEXT,
      delete_at TEXT,
      ephemeral_seconds INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages(chat_id);
    CREATE TABLE IF NOT EXISTS friendships (
      requester_id TEXT NOT NULL,
      addressee_id TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (requester_id, addressee_id)
    );
    CREATE INDEX IF NOT EXISTS idx_friends_addressee ON friendships(addressee_id);
    CREATE TABLE IF NOT EXISTS device_tokens (
      user_id TEXT NOT NULL,
      token TEXT NOT NULL,
      platform TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, token)
    );
  `);
  try {
    db.exec(`ALTER TABLE users ADD COLUMN bio TEXT`);
  } catch {
    /* колонка уже есть */
  }
  try {
    db.exec(`ALTER TABLE users ADD COLUMN profile_theme TEXT`);
  } catch {
    /* колонка уже есть */
  }
  try {
    db.exec(`ALTER TABLE users ADD COLUMN last_seen_at TEXT`);
  } catch {
    /* колонка уже есть */
  }
  try {
    db.exec(`ALTER TABLE messages ADD COLUMN delivered_to TEXT`);
  } catch {
    /* колонка уже есть */
  }
  try {
    db.exec(`ALTER TABLE messages ADD COLUMN read_by TEXT`);
  } catch {
    /* колонка уже есть */
  }
  try {
    db.exec(`ALTER TABLE messages ADD COLUMN silent INTEGER NOT NULL DEFAULT 0`);
  } catch {
    /* колонка уже есть */
  }
  try {
    db.exec(`ALTER TABLE messages ADD COLUMN scheduled_for TEXT`);
  } catch {
    /* колонка уже есть */
  }
  try {
    db.exec(`ALTER TABLE messages ADD COLUMN dispatched_at TEXT`);
  } catch {
    /* колонка уже есть */
  }
  try {
    db.exec(`ALTER TABLE messages ADD COLUMN delete_at TEXT`);
  } catch {
    /* колонка уже есть */
  }
  try {
    db.exec(`ALTER TABLE messages ADD COLUMN ephemeral_seconds INTEGER`);
  } catch {
    /* колонка уже есть */
  }
  try {
    db.exec(`ALTER TABLE messages ADD COLUMN reply_to_id TEXT`);
  } catch {
    /* колонка уже есть */
  }
  try {
    db.exec(`ALTER TABLE messages ADD COLUMN edited_at TEXT`);
  } catch {
    /* колонка уже есть */
  }
  try {
    db.exec(`ALTER TABLE messages ADD COLUMN image TEXT`);
  } catch {
    /* колонка уже есть */
  }
  try {
    db.exec(
      `UPDATE users SET last_seen_at = created_at WHERE last_seen_at IS NULL OR TRIM(COALESCE(last_seen_at, '')) = ''`,
    );
  } catch (e) {
    log.info(`[persist] backfill last_seen_at: ${e}`);
  }
  log.info(`[persist] SQLite: ${dbPath}`);
  return db;
}

function migrateJsonToSqlite(
  database: Database.Database,
  log: { info: (msg: string) => void; warn: (msg: string) => void }
) {
  if (!fs.existsSync(legacyJson)) return;
  const row = database.prepare("SELECT COUNT(*) AS c FROM users").get() as { c: number };
  if (row.c > 0) return;
  try {
    const raw = JSON.parse(fs.readFileSync(legacyJson, "utf-8")) as {
      usersByPhone?: Record<string, PersistUser>;
      messages?: PersistMessage[];
    };
    const insertUser = database.prepare(`
      INSERT OR REPLACE INTO users (phone, id, email, first_name, last_name, username, avatar, bio, profile_theme, last_seen_at, created_at)
      VALUES (@phone, @id, @email, @first_name, @last_name, @username, @avatar, @bio, @profile_theme, @last_seen_at, @created_at)
    `);
    const insertMsg = database.prepare(`
      INSERT OR REPLACE INTO messages (
        id, chat_id, sender_id, text, created_at, delivered_to, read_by,
        silent, scheduled_for, dispatched_at, delete_at, ephemeral_seconds,
        reply_to_id, edited_at, image
      )
      VALUES (
        @id, @chat_id, @sender_id, @text, @created_at, @delivered_to, @read_by,
        @silent, @scheduled_for, @dispatched_at, @delete_at, @ephemeral_seconds,
        @reply_to_id, @edited_at, @image
      )
    `);
    const run = database.transaction(() => {
      for (const [phone, u] of Object.entries(raw.usersByPhone ?? {})) {
        if (!u?.id || !u.username) continue;
        let email = u.email;
        if (email) {
          const n = normalizeEmail(email);
          if (n) email = n;
        }
        insertUser.run({
          phone,
          id: u.id,
          email: email ?? null,
          first_name: u.firstName,
          last_name: u.lastName ?? null,
          username: u.username,
          avatar: u.avatar ?? null,
          bio: u.bio ?? null,
          profile_theme: u.profileTheme ?? null,
          last_seen_at: u.lastSeenAt ?? null,
          created_at: u.createdAt
        });
      }
      for (const m of raw.messages ?? []) {
        if (!m?.id) continue;
        insertMsg.run({
          id: m.id,
          chat_id: m.chatId,
          sender_id: m.senderId,
          text: m.text,
          created_at: m.createdAt,
          delivered_to: JSON.stringify(m.deliveredTo ?? []),
          read_by: JSON.stringify(m.readBy ?? []),
          silent: m.silent ? 1 : 0,
          scheduled_for: m.scheduledFor ?? null,
          dispatched_at: m.dispatchedAt ?? m.createdAt,
          delete_at: m.deleteAt ?? null,
          ephemeral_seconds:
            typeof m.ephemeralSeconds === "number" && Number.isFinite(m.ephemeralSeconds)
              ? Math.max(1, Math.floor(m.ephemeralSeconds))
              : null,
          reply_to_id: m.replyToId ?? null,
          edited_at: m.editedAt ?? null,
          image: m.image ?? null,
        });
      }
    });
    run();
    fs.renameSync(legacyJson, `${legacyJson}.migrated.${Date.now()}.bak`);
    log.info("[persist] legacy messenger-state.json импортирован в SQLite");
  } catch (e) {
    log.warn(`[persist] ошибка миграции JSON: ${e}`);
  }
}

export function loadPersisted(
  users: Map<string, PersistUser>,
  usersById: Map<string, PersistUser>,
  usersByUsername: Map<string, string>,
  messages: PersistMessage[],
  log: { info: (msg: string) => void; warn: (msg: string) => void }
) {
  const database = openDb(log);
  migrateJsonToSqlite(database, log);

  type Row = {
    phone: string;
    id: string;
    email: string | null;
    first_name: string;
    last_name: string | null;
    username: string;
    avatar: string | null;
    bio: string | null;
    profile_theme: string | null;
    last_seen_at: string | null;
    created_at: string;
  };

  const userRows = database.prepare("SELECT * FROM users").all() as Row[];

  for (const r of userRows) {
    const u: PersistUser = {
      id: r.id,
      phone: r.phone,
      email: r.email ?? undefined,
      firstName: r.first_name,
      lastName: r.last_name ?? undefined,
      username: r.username,
      avatar: r.avatar ?? undefined,
      bio: r.bio ?? undefined,
      profileTheme: r.profile_theme ?? undefined,
      lastSeenAt:
        r.last_seen_at && String(r.last_seen_at).trim() !== ''
          ? r.last_seen_at
          : r.created_at,
      createdAt: r.created_at
    };
    if (u.email) {
      const n = normalizeEmail(u.email);
      if (n) u.email = n;
    }
    users.set(r.phone, u);
    usersById.set(u.id, u);
    usersByUsername.set(usernameKey(u.username), r.phone);
  }

  type MRow = {
    id: string;
    chat_id: string;
    sender_id: string;
    text: string;
    created_at: string;
    delivered_to?: string | null;
    read_by?: string | null;
    silent?: number | null;
    scheduled_for?: string | null;
    dispatched_at?: string | null;
    delete_at?: string | null;
    ephemeral_seconds?: number | null;
    reply_to_id?: string | null;
    edited_at?: string | null;
    image?: string | null;
  };
  const msgRows = database
    .prepare("SELECT * FROM messages ORDER BY created_at")
    .all() as MRow[];

  messages.length = 0;
  for (const r of msgRows) {
    let deliveredTo: string[] = [];
    let readBy: string[] = [];
    try {
      if (r.delivered_to && String(r.delivered_to).trim() !== "") {
        const p = JSON.parse(String(r.delivered_to));
        if (Array.isArray(p) && p.every((x) => typeof x === "string")) {
          deliveredTo = p;
        }
      }
    } catch {
      /* ignore */
    }
    try {
      if (r.read_by && String(r.read_by).trim() !== "") {
        const p = JSON.parse(String(r.read_by));
        if (Array.isArray(p) && p.every((x) => typeof x === "string")) {
          readBy = p;
        }
      }
    } catch {
      /* ignore */
    }
    messages.push({
      id: r.id,
      chatId: r.chat_id,
      senderId: r.sender_id,
      text: r.text,
      createdAt: r.created_at,
      deliveredTo,
      readBy,
      silent: !!r.silent,
      scheduledFor: r.scheduled_for ?? undefined,
      dispatchedAt: r.dispatched_at ?? undefined,
      deleteAt: r.delete_at ?? undefined,
      ephemeralSeconds:
        typeof r.ephemeral_seconds === "number" && Number.isFinite(r.ephemeral_seconds)
          ? r.ephemeral_seconds
          : undefined,
      replyToId:
        typeof r.reply_to_id === "string" && r.reply_to_id.trim() !== ""
          ? r.reply_to_id
          : undefined,
      editedAt:
        typeof r.edited_at === "string" && r.edited_at.trim() !== ""
          ? r.edited_at
          : undefined,
      image:
        typeof r.image === "string" && r.image.trim() !== ""
          ? r.image
          : undefined,
    });
  }

  log.info(
    `[persist] из SQLite: ${userRows.length} пользователей, ${msgRows.length} сообщений`
  );
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export function schedulePersist(
  users: Map<string, PersistUser>,
  messages: PersistMessage[],
  log: { info: (msg: string) => void },
  friendships?: PersistFriendship[]
) {
  if (!db) {
    openDb(log);
  }
  const database = db!;

  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const delM = database.prepare("DELETE FROM messages");
      const delU = database.prepare("DELETE FROM users");
      const delF = database.prepare("DELETE FROM friendships");
      const insU = database.prepare(`
        INSERT INTO users (phone, id, email, first_name, last_name, username, avatar, bio, profile_theme, last_seen_at, created_at)
        VALUES (@phone, @id, @email, @first_name, @last_name, @username, @avatar, @bio, @profile_theme, @last_seen_at, @created_at)
      `);
      const insM = database.prepare(`
        INSERT INTO messages (
          id, chat_id, sender_id, text, created_at, delivered_to, read_by,
          silent, scheduled_for, dispatched_at, delete_at, ephemeral_seconds,
          reply_to_id, edited_at, image
        )
        VALUES (
          @id, @chat_id, @sender_id, @text, @created_at, @delivered_to, @read_by,
          @silent, @scheduled_for, @dispatched_at, @delete_at, @ephemeral_seconds,
          @reply_to_id, @edited_at, @image
        )
      `);
      const insF = database.prepare(`
        INSERT INTO friendships (requester_id, addressee_id, status, created_at)
        VALUES (@requester_id, @addressee_id, @status, @created_at)
      `);

      const run = database.transaction(() => {
        delM.run();
        delU.run();
        delF.run();
        for (const [phone, u] of users) {
          insU.run({
            phone,
            id: u.id,
            email: u.email ?? null,
            first_name: u.firstName,
            last_name: u.lastName ?? null,
            username: u.username,
            avatar: u.avatar ?? null,
            bio: u.bio ?? null,
            profile_theme: u.profileTheme ?? null,
            last_seen_at: u.lastSeenAt ?? null,
            created_at: u.createdAt
          });
        }
        for (const m of messages) {
          insM.run({
            id: m.id,
            chat_id: m.chatId,
            sender_id: m.senderId,
            text: m.text,
            created_at: m.createdAt,
            delivered_to: JSON.stringify(m.deliveredTo ?? []),
            read_by: JSON.stringify(m.readBy ?? []),
            silent: m.silent ? 1 : 0,
            scheduled_for: m.scheduledFor ?? null,
            dispatched_at: m.dispatchedAt ?? m.createdAt,
            delete_at: m.deleteAt ?? null,
            ephemeral_seconds:
              typeof m.ephemeralSeconds === "number" && Number.isFinite(m.ephemeralSeconds)
                ? Math.max(1, Math.floor(m.ephemeralSeconds))
                : null,
            reply_to_id: m.replyToId ?? null,
            edited_at: m.editedAt ?? null,
            image: m.image ?? null,
          });
        }
        for (const f of friendships ?? []) {
          insF.run({
            requester_id: f.requesterId,
            addressee_id: f.addresseeId,
            status: f.status,
            created_at: f.createdAt
          });
        }
      });
      run();
    } catch (e) {
      log.info(`[persist] ошибка записи SQLite: ${e}`);
    }
  }, 300);
}

/** Лимит сообщений на один чат в ответе API (переменная окружения). */
export function getMessagesPerChatLimit(): number {
  const n = Number(process.env.MESSAGES_PER_CHAT_LIMIT);
  if (Number.isFinite(n) && n > 0) {
    return Math.min(Math.floor(n), 50_000);
  }
  return 2000;
}

export function upsertDeviceToken(
  userId: string,
  token: string,
  platform: string,
  log: { info: (msg: string) => void },
): void {
  const database = openDb(log);
  database
    .prepare(
      `
    INSERT INTO device_tokens (user_id, token, platform, updated_at)
    VALUES (@user_id, @token, @platform, @updated_at)
    ON CONFLICT(user_id, token) DO UPDATE SET
      platform = excluded.platform,
      updated_at = excluded.updated_at
  `,
    )
    .run({
      user_id: userId,
      token,
      platform,
      updated_at: new Date().toISOString(),
    });
}

export function deleteDeviceToken(
  userId: string,
  token: string,
  log: { info: (msg: string) => void },
): void {
  const database = openDb(log);
  database
    .prepare("DELETE FROM device_tokens WHERE user_id = ? AND token = ?")
    .run(userId, token);
}

export function loadFriendships(log: { info: (msg: string) => void }): PersistFriendship[] {
  const database = openDb(log);
  type FRow = {
    requester_id: string;
    addressee_id: string;
    status: string;
    created_at: string;
  };
  const rows = database.prepare("SELECT * FROM friendships").all() as FRow[];
  const out: PersistFriendship[] = [];
  for (const r of rows) {
    if (r.status !== "pending" && r.status !== "accepted") continue;
    out.push({
      requesterId: r.requester_id,
      addresseeId: r.addressee_id,
      status: r.status as "pending" | "accepted",
      createdAt: r.created_at
    });
  }
  return out;
}
