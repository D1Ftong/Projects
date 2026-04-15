/** Черновик email на шаге «Настройка профиля» — переживает F5 и открытие PWA с экрана «Домой». */
const KEY = 'nodum_pending_profile_email';
const STEP_KEY = 'nodum_pending_registration_step';
const KIND_KEY = 'nodum_pending_registration_kind';
const CODE_REQ_KEY = 'nodum_pending_registration_code_required';

export type PendingRegistrationStep = 'verify' | 'profile';
export type PendingRegistrationKind = 'login' | 'register';

export function readPendingProfileEmail(): string | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const v = sessionStorage.getItem(KEY);
    return v && v.length > 0 ? v : null;
  } catch {
    return null;
  }
}

export function readPendingRegistrationStep(): PendingRegistrationStep | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const s = sessionStorage.getItem(STEP_KEY);
    if (s === 'verify' || s === 'profile') return s;
    return null;
  } catch {
    return null;
  }
}

export function readPendingRegistrationKind(): PendingRegistrationKind | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const k = sessionStorage.getItem(KIND_KEY);
    if (k === 'login' || k === 'register') return k;
    return null;
  } catch {
    return null;
  }
}

export function readPendingRegistrationCodeRequired(): boolean {
  try {
    if (typeof sessionStorage === 'undefined') return false;
    return sessionStorage.getItem(CODE_REQ_KEY) === '1';
  } catch {
    return false;
  }
}

/** Только email (устар.: для шага укажите writePendingRegistration). */
export function writePendingProfileEmail(email: string): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(KEY, email);
  } catch {
    /* quota / private mode */
  }
}

/** Сохранить email и шаг регистрации/входа (после F5 восстановить нужный экран). */
export function writePendingRegistration(
  email: string,
  step: PendingRegistrationStep,
  kind?: PendingRegistrationKind,
  opts?: { codeRequired?: boolean },
): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(KEY, email);
    sessionStorage.setItem(STEP_KEY, step);
    if (kind) sessionStorage.setItem(KIND_KEY, kind);
    else sessionStorage.removeItem(KIND_KEY);
    if (opts?.codeRequired) sessionStorage.setItem(CODE_REQ_KEY, '1');
    else sessionStorage.removeItem(CODE_REQ_KEY);
  } catch {
    /* quota / private mode */
  }
}

export function clearPendingProfileEmail(): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.removeItem(KEY);
    sessionStorage.removeItem(STEP_KEY);
    sessionStorage.removeItem(KIND_KEY);
    sessionStorage.removeItem(CODE_REQ_KEY);
  } catch {
    /* ignore */
  }
}
