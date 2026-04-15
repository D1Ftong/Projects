#!/usr/bin/env node
/**
 * Смок-тест SMTP: verify() + тестовое письмо (как код регистрации).
 * Запуск из каталога apps/api:
 *   npm run test:smtp
 *   npm run test:smtp -- recipient@example.com
 *
 * Подхватывает apps/api/.env через node --env-file-if-exists (см. package.json).
 */

import {
  isEmailConfigured,
  verifyConnectionWithError,
  sendVerificationEmail,
  getEmailStatus,
} from "../dist/email.js";

const to = process.argv[2]?.trim() || process.env.SMTP_SMOKE_TO?.trim() || "";

console.log("[smtp-smoke] Статус:", JSON.stringify(getEmailStatus(), null, 2));

if (!isEmailConfigured()) {
  console.error(
    "[smtp-smoke] FAIL: задайте SMTP_USER, SMTP_PASS (и при необходимости SMTP_HOST/PORT) в .env",
  );
  process.exit(1);
}

const verifyResult = await verifyConnectionWithError();
if (!verifyResult.ok) {
  console.error(
    "[smtp-smoke] FAIL: verify() —",
    verifyResult.error || "unknown",
    "\n  Подсказка: Timeweb — либо 465 + SMTP_SECURE=true, либо 587 + SMTP_SECURE=false.",
  );
  process.exit(1);
}
console.log("[smtp-smoke] OK: SMTP-соединение принято сервером");

const recipient = to || process.env.SMTP_USER?.trim();
if (!recipient) {
  console.error(
    "[smtp-smoke] FAIL: укажите получателя: npm run test:smtp -- you@domain.ru или SMTP_SMOKE_TO в .env",
  );
  process.exit(1);
}

const code = String(Math.floor(100000 + Math.random() * 900000));
const result = await sendVerificationEmail(recipient, code, "Смок-тест");

if (!result.success) {
  console.error("[smtp-smoke] FAIL: отправка:", result.error);
  process.exit(1);
}

console.log("[smtp-smoke] OK: письмо отправлено →", recipient);
console.log("[smtp-smoke] messageId:", result.messageId);
if (process.env.NODE_ENV !== "production") {
  console.log("[smtp-smoke] (dev) тестовый код в письме:", code);
}
console.log("[smtp-smoke] Готово.");
