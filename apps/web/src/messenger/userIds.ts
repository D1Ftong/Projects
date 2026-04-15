/**
 * Сравнение идентификаторов (UUID и др.): trim, регистр, для UUID — без дефисов,
 * иначе «своё» и «чужое» и меню редактирования ломаются при разном формате id.
 */
export function sameUserId(a: string | undefined, b: string | undefined): boolean {
  const x = (a ?? '').trim();
  const y = (b ?? '').trim();
  if (x.length === 0 || y.length === 0) return false;
  if (x === y) return true;
  if (x.toLowerCase() === y.toLowerCase()) return true;
  const nx = x.replace(/-/g, '').toLowerCase();
  const ny = y.replace(/-/g, '').toLowerCase();
  if (nx.length === 32 && ny.length === 32 && nx === ny) return true;
  return false;
}

/** Соответствие id сообщений (тот же алгоритм, что и для пользователей). */
export function sameMessageId(a: string | undefined, b: string | undefined): boolean {
  return sameUserId(a, b);
}

/**
 * Id для PATCH/DELETE: берём тот вариант строки, что уже лежит в кэше чата,
 * чтобы совпадало с сервером и не было рассинхрона форматов UUID.
 */
export function resolveCanonicalMessageId(
  messages: { id: string }[] | undefined,
  looseId: string,
): string {
  if (!messages?.length) return looseId;
  const found = messages.find((m) => sameMessageId(m.id, looseId));
  return found?.id ?? looseId;
}
