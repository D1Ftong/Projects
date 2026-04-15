/**
 * Единое представление email для поиска и ключей верификации.
 */
export function normalizeEmail(email: string | undefined | null): string | undefined {
  if (email == null || typeof email !== "string") return undefined;
  let t = email.trim().normalize("NFKC");
  t = t.replace(/[\u200B-\u200D\uFEFF\u202A-\u202E]/g, "");
  t = t.toLowerCase();
  if (!t) return undefined;

  const at = t.lastIndexOf("@");
  if (at <= 0) return t;

  let local = t.slice(0, at);
  const domain = t.slice(at + 1);
  // Gmail игнорирует точки в локальной части — приводим к одному виду
  if (domain === "gmail.com" || domain === "googlemail.com") {
    local = local.replace(/\./g, "");
    t = `${local}@${domain}`;
  }

  return t;
}
