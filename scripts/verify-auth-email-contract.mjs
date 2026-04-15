#!/usr/bin/env node
/**
 * Контракт POST /api/v1/auth/email и GET /api/v1/auth/me.
 *
 * Запуск локально (нужен запущенный API):
 *   node scripts/verify-auth-email-contract.mjs
 *   node scripts/verify-auth-email-contract.mjs http://127.0.0.1:3001
 *
 * Прогон против прод/стейдж API (без UI):
 *   API_BASE=https://api.example.com node scripts/verify-auth-email-contract.mjs
 *
 * Проверка «существующий аккаунт» (иначе шаг пропускается с предупреждением):
 *   AUTH_CONTRACT_EXISTING_EMAIL=you@mail.com node scripts/verify-auth-email-contract.mjs https://api.example.com
 *
 * Код выхода: 0 — контракт соблюдён, 1 — нет.
 */

const base = (process.argv[2] || process.env.API_BASE || "http://127.0.0.1:3001").replace(
  /\/$/,
  ""
);
const existingEmail = process.env.AUTH_CONTRACT_EXISTING_EMAIL?.trim() || "";

function fail(msg) {
  console.error("FAIL:", msg);
  process.exit(1);
}

function ok(msg) {
  console.log("OK:", msg);
}

function isJwt(s) {
  if (typeof s !== "string") return false;
  const p = s.split(".");
  return p.length === 3 && p.every((x) => x.length > 0);
}

async function postJson(path, body) {
  const r = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    fail(`non-JSON ${path} HTTP ${r.status}: ${text.slice(0, 240)}`);
  }
  return { status: r.status, json, text };
}

async function getMe(token) {
  const r = await fetch(`${base}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
  });
  const text = await r.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    return { status: r.status, json: null, text };
  }
  return { status: r.status, json, text };
}

async function main() {
  console.log(`=== Auth email contract ===\nbase=${base}\n`);

  const health = await fetch(`${base}/health`).catch(() => null);
  if (!health?.ok) {
    fail(
      `GET /health недоступен (${health?.status ?? "no response"}). Запустите API или укажите верный API_BASE.`
    );
  }
  ok("GET /health");

  const rand = `verify_${Date.now()}@nodum.contract.test`;
  const { status, json } = await postJson("/api/v1/auth/email", { email: rand });
  if (status !== 200) {
    fail(`новый email: HTTP ${status} ${JSON.stringify(json)}`);
  }
  if (json.accountExists !== false) {
    fail(
      `новый email: ожидался accountExists: false, получено: ${JSON.stringify(json?.accountExists)}`
    );
  }
  if (json.user || json.accessToken) {
    fail(`новый email: не должно быть user/accessToken, получено: ${JSON.stringify(json)}`);
  }
  ok("POST /auth/email (новый email): accountExists=false, без user/token");

  if (!existingEmail) {
    console.log(
      "\nSKIP: проверка существующего аккаунта. Задайте AUTH_CONTRACT_EXISTING_EMAIL=email@домен для полного прогона."
    );
    console.log("=== Частичный прогон OK (новый email) ===");
    return;
  }

  const ex = await postJson("/api/v1/auth/email", { email: existingEmail });
  if (ex.status !== 200) {
    fail(`существующий email: HTTP ${ex.status} ${JSON.stringify(ex.json)}`);
  }
  if (ex.json.accountExists !== true) {
    fail(
      `существующий email: ожидался accountExists: true, получено: ${JSON.stringify(ex.json?.accountExists)}`
    );
  }
  if (!ex.json.user || typeof ex.json.user.id !== "string") {
    fail(`существующий email: нет user.id в JSON: ${JSON.stringify(ex.json)}`);
  }
  const tok =
    (typeof ex.json.accessToken === "string" && ex.json.accessToken) ||
    (ex.json.session &&
      typeof ex.json.session === "object" &&
      typeof ex.json.session.accessToken === "string" &&
      ex.json.session.accessToken) ||
    "";
  if (!tok) {
    fail(
      `существующий email: нет accessToken ни в корне, ни в session (поля: ${Object.keys(ex.json).join(", ")}). ` +
        `Перезапустите API с актуальным dist/server.js и задайте API_JWT_SECRET в production.`
    );
  }
  if (!isJwt(tok)) {
    fail(`существующий email: accessToken не похож на JWT (первые 40 символов): ${String(tok).slice(0, 40)}`);
  }
  ok("POST /auth/email (существующий): accountExists=true, user + JWT");

  const me = await getMe(tok);
  if (me.status !== 200 || !me.json || typeof me.json.id !== "string") {
    fail(`GET /auth/me: HTTP ${me.status} body=${me.text?.slice(0, 400)}`);
  }
  if (me.json.id !== ex.json.user.id) {
    fail(`GET /auth/me: id не совпал с user из /auth/email`);
  }
  ok("GET /auth/me с Bearer совпадает с пользователем из /auth/email");

  console.log("\n=== Полный контракт OK ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
