/**
 * Отправка писем только через SMTP (Timeweb и любые совместимые серверы).
 *
 * Timeweb (типично):
 *   SMTP_HOST=smtp.timeweb.ru
 *   SMTP_PORT=465
 *   SMTP_SECURE=true
 *   SMTP_USER=noreply@ваш-домен.ru
 *   SMTP_PASS=пароль_ящика
 *   SMTP_FROM=noreply@ваш-домен.ru
 *   SMTP_FROM_NAME=Nodum
 *
 * Порт 587 + STARTTLS: SMTP_PORT=587 и SMTP_SECURE=false
 */

import nodemailer from "nodemailer";

const SMTP_HOST = process.env.SMTP_HOST || "smtp.timeweb.ru";
const SMTP_PORT = Number(process.env.SMTP_PORT || 465);
const SMTP_USER = process.env.SMTP_USER || "";
const SMTP_PASS = process.env.SMTP_PASS || "";
const SMTP_FROM = process.env.SMTP_FROM || SMTP_USER || "noreply@noda-online.ru";
const SMTP_FROM_NAME = process.env.SMTP_FROM_NAME || "Nodum";

/** Timeweb / SMTPS: порт 465 → implicit TLS (secure: true). 587/2525/25 → STARTTLS (secure: false), если не задано явно. */
const SMTP_SECURE: boolean = (() => {
  const raw = process.env.SMTP_SECURE?.trim().toLowerCase();
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (SMTP_PORT === 465) return true;
  return false;
})();

let transporter: nodemailer.Transporter | null = null;
if (SMTP_USER && SMTP_PASS) {
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_SECURE,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    tls: { rejectUnauthorized: false },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });
}

export function isEmailConfigured(): boolean {
  return !!(transporter && SMTP_USER && SMTP_PASS);
}

async function sendWithSMTP(
  to: string,
  subject: string,
  text: string,
  html: string,
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  if (!transporter) {
    return { success: false, error: "SMTP not configured (SMTP_USER/SMTP_PASS)" };
  }

  try {
    const info = await transporter.sendMail({
      from: `"${SMTP_FROM_NAME}" <${SMTP_FROM}>`,
      to,
      subject,
      text,
      html,
    });

    console.log(`[SMTP] Email sent to ${to}, messageId: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("[SMTP] Send failed:", msg);
    return { success: false, error: msg };
  }
}

export async function sendVerificationEmail(
  email: string,
  code: string,
  firstName?: string,
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  if (!isEmailConfigured()) {
    console.log(`[EMAIL MOCK] To: ${email}, Code: ${code}`);
    return { success: true, messageId: "mock" };
  }

  const greeting = firstName ? `Привет, ${firstName}!` : "Здравствуйте!";
  const subject = "Код подтверждения регистрации";

  const textContent = `${greeting}\n\nВаш код подтверждения для регистрации в Nodum: ${code}\n\nКод действителен в течение 10 минут.\n\nЕсли письма нет во «Входящих», проверьте папку «Спам» или «Нежелательная почта» — такие сообщения иногда фильтруются почтовыми сервисами.\n\nЕсли вы не запрашивали этот код, просто проигнорируйте это письмо.`;

  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background: #f5f5f5;">
      <div style="background: white; padding: 30px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
        <div style="text-align: center; margin-bottom: 30px;">
          <h2 style="color: #1a2332; margin: 0;">Nodum</h2>
          <p style="color: #64748b; margin: 5px 0 0 0;">Мессенджер нового поколения</p>
        </div>
        <p style="font-size: 16px; color: #334155; margin-bottom: 20px;">${greeting}</p>
        <p style="font-size: 16px; color: #334155;">Ваш код подтверждения для регистрации:</p>
        <div style="background: #f1f5f9; padding: 20px; border-radius: 8px; text-align: center; margin: 20px 0;">
          <span style="font-size: 32px; font-weight: bold; color: #34d399; letter-spacing: 5px;">${code}</span>
        </div>
        <p style="font-size: 14px; color: #64748b; margin-top: 20px;">
          Код действителен в течение <strong>10 минут</strong>.
        </p>
        <p style="font-size: 13px; color: #b45309; background: #fffbeb; padding: 12px 14px; border-radius: 8px; border: 1px solid #fcd34d; margin: 16px 0 0 0;">
          Нет письма во «Входящих»? Загляните в «Спам» или «Нежелательная почта» и при необходимости отметьте его как «Не спам».
        </p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 30px 0;">
        <p style="font-size: 13px; color: #94a3b8; margin: 0;">
          Если вы не запрашивали этот код, просто проигнорируйте это письмо.
        </p>
      </div>
      <p style="text-align: center; font-size: 12px; color: #94a3b8; margin-top: 20px;">
        © 2026 Nodum Messenger. Все права защищены.<br>
        <a href="https://noda-online.ru" style="color: #34d399;">noda-online.ru</a>
      </p>
    </div>
  `;

  return sendWithSMTP(email, subject, textContent, htmlContent);
}

export async function verifyConnection(): Promise<boolean> {
  if (!transporter) return false;
  try {
    await transporter.verify();
    return true;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[SMTP] verify failed:", msg);
    return false;
  }
}

/** Для диагностики (смок-тест): та же проверка, но с текстом ошибки. */
export async function verifyConnectionWithError(): Promise<{ ok: boolean; error?: string }> {
  if (!transporter) return { ok: false, error: "no transporter" };
  try {
    await transporter.verify();
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[SMTP] verify failed:", msg);
    return { ok: false, error: msg };
  }
}

export function getEmailStatus(): {
  configured: boolean;
  provider: string;
  from: string;
  host: string;
  port: number;
  secure: boolean;
} {
  const ok = isEmailConfigured();
  return {
    configured: ok,
    provider: ok ? "smtp" : "none",
    from: ok ? SMTP_FROM : "",
    host: ok ? SMTP_HOST : "",
    port: ok ? SMTP_PORT : 0,
    secure: ok ? SMTP_SECURE : false,
  };
}
