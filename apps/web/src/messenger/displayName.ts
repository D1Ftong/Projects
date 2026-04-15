import type { PublicUser } from '../components/UserSearch';

/** Имя для UI: ФИ из профиля, иначе логин. */
export function publicUserDisplayName(user: {
  firstName: string;
  lastName?: string;
  username: string;
}): string {
  const n = `${user.firstName} ${user.lastName ?? ''}`.trim();
  return n || user.username;
}
