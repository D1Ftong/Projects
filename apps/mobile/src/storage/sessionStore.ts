import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "../types/domain";

const SESSION_KEY = "nodum_mobile_session";

export async function loadSession(): Promise<Session | null> {
  const raw = await AsyncStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Session;
    if (parsed?.accessToken && parsed.user?.id) return parsed;
  } catch {
    /* ignore invalid payload */
  }
  return null;
}

export async function saveSession(session: Session): Promise<void> {
  await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export async function clearSession(): Promise<void> {
  await AsyncStorage.removeItem(SESSION_KEY);
}
