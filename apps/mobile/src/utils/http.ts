export async function parseJson<T>(r: Response): Promise<T | null> {
  try {
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

export function errorMessage(
  err: unknown,
  fallback: string,
): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  return fallback;
}
