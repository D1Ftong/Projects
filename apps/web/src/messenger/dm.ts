/** Идентификатор личного чата на API (два user id в отсортированном порядке). */
export function dmChatId(userIdA: string, userIdB: string): string {
  return `dm:${[userIdA, userIdB].sort().join(':')}`;
}
