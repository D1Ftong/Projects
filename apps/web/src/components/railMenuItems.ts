import type { RailTab } from "../hooks/useRailStorage";

export const RAIL_MENU_ITEMS: { tab: RailTab; label: string; hint: string }[] = [
  { tab: "all", label: "Чаты", hint: "Все чаты" },
  { tab: "friends", label: "Друзья", hint: "Только друзья" },
  { tab: "folders", label: "Папки", hint: "Папки с чатами" },
  { tab: "starred", label: "Избранное", hint: "Избранные чаты" },
  { tab: "archive", label: "Архив", hint: "Архив переписок" },
];
