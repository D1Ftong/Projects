import type { LocalMessage } from "../messenger/types";
import type { PublicUser } from "../components/UserSearch";

function formatExportTime(ts: number): string {
  try {
    return new Date(ts).toISOString().replace("T", " ").slice(0, 19);
  } catch {
    return String(ts);
  }
}

/** Текстовый экспорт переписки для скачивания. */
export function buildChatExportText(params: {
  title: string;
  messages: LocalMessage[];
  currentUserId?: string;
  currentUserLabel: string;
  peerUser?: PublicUser | null;
}): string {
  const { title, messages, currentUserId, currentUserLabel, peerUser } = params;
  const lines: string[] = [
    `Nodum — экспорт диалога`,
    `Чат: ${title}`,
    `Дата выгрузки: ${new Date().toISOString()}`,
    "",
  ];
  if (peerUser) {
    lines.push(
      `Собеседник: ${peerUser.firstName} ${peerUser.lastName ?? ""} (@${peerUser.username})`,
      "",
    );
  }
  const sorted = [...messages].sort((a, b) => a.createdAt - b.createdAt);
  for (const m of sorted) {
    const own =
      currentUserId && m.senderId && m.senderId === currentUserId;
    const who = own ? currentUserLabel : title;
    lines.push(`[${formatExportTime(m.createdAt)}] ${who}:`, m.text, "");
  }
  return lines.join("\n");
}

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
