export interface User {
  id: string;
  phone: string;
  email?: string;
  firstName: string;
  lastName?: string;
  username: string;
  avatar?: string;
  /** Публичное «о себе» (до 500 символов). */
  bio?: string;
  /** Тема карточки профиля (видна всем). */
  profileTheme?: string;
  /** Последняя активность (мс), с сервера. */
  lastSeenAt?: number | null;
  createdAt: string;
}

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  text: string;
  createdAt: string;
}

export interface VerificationCode {
  phone?: string;
  email?: string;
  code: string;
  expiresAt: number;
}

export type AppTheme = 'light' | 'dark';
export type ChatThemePreset = 'nodum' | 'forest' | 'ocean' | 'sunset' | 'mono' | 'custom';
