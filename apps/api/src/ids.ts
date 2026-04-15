/** Сравнение user id (UUID с/без дефисов, регистр hex). */
export function idsMatch(a: string, b: string): boolean {
  const ta = a.trim();
  const tb = b.trim();
  if (ta === tb) return true;
  const ca = ta.replace(/-/g, "").toLowerCase();
  const cb = tb.replace(/-/g, "").toLowerCase();
  return ca.length > 0 && ca === cb;
}
