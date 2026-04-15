import { normalizeEmail } from '@messenger/shared';
import type { User } from '../types';
import { apiUrl } from '../api/config';

export type AuthEmailJson = {
  error?: string;
  accountExists?: boolean;
  /** true — на почту ушёл код, нужен шаг ввода; false — dev-режим без письма */
  codeSent?: boolean;
  user?: User;
  accessToken?: string;
};

export type VerifyEmailJson = {
  error?: string;
  exists?: boolean;
  user?: User;
  accessToken?: string;
  tokenType?: string;
};

export type RegisterJson = {
  error?: string;
  user?: User;
  accessToken?: string;
  tokenType?: string;
};

/** 409 при регистрации — email уже занят; имеет смысл повторить /auth/email и войти. */
export function isEmailAlreadyRegisteredError(message: string | undefined): boolean {
  if (!message) return false;
  const m = message.toLowerCase();
  return (
    m.includes('email already registered') ||
    m.includes('already registered') ||
    message.includes('уже зарегистрирован')
  );
}

async function parseJsonUnknown(r: Response): Promise<unknown> {
  try {
    const text = await r.text();
    if (!text.trim()) return null;
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** JWT в произвольной вложенности (прокси кладёт токен в session/token и т.д.) */
function looksLikeJwt(s: string): boolean {
  const p = s.split('.');
  return p.length === 3 && p.every((x) => x.length > 0);
}

function findJwtInValue(v: unknown, depth = 0): string | undefined {
  if (depth > 12) return undefined;
  if (typeof v === 'string') {
    const s = v.trim();
    if (looksLikeJwt(s)) return s;
    return undefined;
  }
  if (!v || typeof v !== 'object') return undefined;
  for (const val of Object.values(v)) {
    const f = findJwtInValue(val, depth + 1);
    if (f) return f;
  }
  return undefined;
}

function truthyAccountFlag(v: unknown): boolean | undefined {
  if (v === true || v === 1) return true;
  if (v === false || v === 0) return false;
  if (v === 'true' || v === '1') return true;
  if (v === 'false' || v === '0') return false;
  return undefined;
}

/** Прод / прокси иногда отдают snake_case или оборачивают поля в `data`. */
function normalizeAuthEmailPayload(raw: unknown): AuthEmailJson | null {
  if (!raw || typeof raw !== 'object') return null;
  let o = raw as Record<string, unknown>;
  if (o.data && typeof o.data === 'object' && !Array.isArray(o.data)) {
    o = { ...o, ...(o.data as Record<string, unknown>) };
  }
  if (o.result && typeof o.result === 'object' && !Array.isArray(o.result)) {
    o = { ...o, ...(o.result as Record<string, unknown>) };
  }
  if (o.payload && typeof o.payload === 'object' && !Array.isArray(o.payload)) {
    o = { ...o, ...(o.payload as Record<string, unknown>) };
  }
  const errRaw = o.error ?? o.message;
  /* Только явные поля API. Поле `exists` у чужих ответов = «email найден» без JWT — давало ложный accountExists */
  const accountExists: boolean | undefined =
    truthyAccountFlag(o.accountExists) ?? truthyAccountFlag(o.account_exists);
  let user = (o.user ?? o.profile ?? o.account) as User | undefined;
  if (typeof user === 'string') {
    try {
      user = JSON.parse(user) as User;
    } catch {
      user = undefined;
    }
  }
  const tokenCandidates = [
    o.accessToken,
    o.access_token,
    o.token,
    o.jwt,
    o.id_token,
    o.bearerToken,
    (o.session as Record<string, unknown> | undefined)?.accessToken,
    (o.session as Record<string, unknown> | undefined)?.token,
  ];
  let accessToken = tokenCandidates.find((x) => typeof x === 'string' && (x as string).length > 0) as
    | string
    | undefined;
  if (!accessToken) {
    accessToken = findJwtInValue(raw);
  }
  let codeSent: boolean | undefined;
  if (o.codeSent === true || o.code_sent === true) codeSent = true;
  else if (o.codeSent === false || o.code_sent === false) codeSent = false;
  /*
   * Если нет ни user, ни токена — флаг «аккаунт есть» нельзя трактовать как готовый вход,
   * кроме случая codeSent (вход/регистрация по коду из письма).
   */
  let acc = accountExists;
  if (
    acc === true &&
    !user &&
    typeof accessToken !== 'string' &&
    codeSent !== true
  ) {
    acc = undefined;
  }
  return {
    error: typeof errRaw === 'string' ? errRaw : undefined,
    accountExists: acc,
    codeSent,
    user,
    accessToken,
  };
}

function normalizeRegisterPayload(raw: unknown): RegisterJson | null {
  if (!raw || typeof raw !== 'object') return null;
  let o = raw as Record<string, unknown>;
  if (o.data && typeof o.data === 'object' && !Array.isArray(o.data)) {
    o = { ...o, ...(o.data as Record<string, unknown>) };
  }
  const errRaw = o.error ?? o.message;
  const user = o.user as User | undefined;
  const tokenCandidates = [o.accessToken, o.access_token, o.token, o.jwt];
  const accessToken = tokenCandidates.find((x) => typeof x === 'string' && (x as string).length > 0) as
    | string
    | undefined;
  return {
    error: typeof errRaw === 'string' ? errRaw : undefined,
    user,
    accessToken,
    tokenType: typeof o.tokenType === 'string' ? o.tokenType : typeof o.token_type === 'string' ? o.token_type : undefined,
  };
}

function humanHttpError(status: number): string {
  if (status === 502 || status === 503 || status === 504) {
    return 'Сервер временно недоступен. Попробуйте позже.';
  }
  if (status === 429) {
    return 'Слишком много попыток. Подождите немного.';
  }
  return `Ошибка сервера (${status})`;
}

async function fetchAuthEmailOnce(
  email: string
): Promise<{ ok: boolean; status: number; data: AuthEmailJson | null }> {
  const body = JSON.stringify({ email: normalizeEmail(email) ?? email });
  let r: Response;
  try {
    r = await fetch(apiUrl('/api/v1/auth/email'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  } catch {
    return { ok: false, status: 0, data: { error: 'Нет сети' } };
  }
  const raw = await parseJsonUnknown(r);
  let data = normalizeAuthEmailPayload(raw);
  if (data && typeof data.accessToken !== 'string') {
    const xh =
      r.headers.get('x-access-token') ??
      r.headers.get('X-Access-Token') ??
      r.headers.get('x-auth-token');
    if (xh?.trim()) {
      data = { ...data, accessToken: xh.trim() };
    } else {
      const auth = r.headers.get('Authorization') ?? r.headers.get('authorization');
      if (auth?.startsWith('Bearer ')) {
        const t = auth.slice(7).trim();
        if (t) data = { ...data, accessToken: t };
      }
    }
  }
  if (!data && !r.ok) {
    return {
      ok: false,
      status: r.status,
      data: { error: humanHttpError(r.status) },
    };
  }
  return { ok: r.ok, status: r.status, data };
}

/** Дополняем профиль, если в ответе /auth/email есть только JWT (частый кейс за прокси). */
export async function fetchUserByAccessToken(accessToken: string): Promise<User | null> {
  let r: Response;
  try {
    r = await fetch(apiUrl('/api/v1/auth/me'), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
  } catch {
    return null;
  }
  if (!r.ok) return null;
  try {
    return (await r.json()) as User;
  } catch {
    return null;
  }
}

function normalizeVerifyPayload(raw: unknown): VerifyEmailJson | null {
  if (!raw || typeof raw !== 'object') return null;
  let o = raw as Record<string, unknown>;
  if (o.data && typeof o.data === 'object' && !Array.isArray(o.data)) {
    o = { ...o, ...(o.data as Record<string, unknown>) };
  }
  const errRaw = o.error ?? o.message;
  const exists = truthyAccountFlag(o.exists);
  const user = o.user as User | undefined;
  const tokenCandidates = [o.accessToken, o.access_token, o.token, o.jwt];
  const accessToken = tokenCandidates.find(
    (x) => typeof x === 'string' && (x as string).length > 0,
  ) as string | undefined;
  return {
    error: typeof errRaw === 'string' ? errRaw : undefined,
    exists: exists === true ? true : exists === false ? false : undefined,
    user,
    accessToken,
    tokenType:
      typeof o.tokenType === 'string'
        ? o.tokenType
        : typeof o.token_type === 'string'
          ? o.token_type
          : undefined,
  };
}

/**
 * Шаг 2: проверка кода из письма (новый пользователь → дальше профиль; существующий → вход).
 */
export async function requestVerifyEmail(
  email: string,
  code: string,
): Promise<{ ok: boolean; status: number; data: VerifyEmailJson | null }> {
  const body = JSON.stringify({
    email: normalizeEmail(email) ?? email,
    code: code.trim(),
  });
  let r: Response;
  try {
    r = await fetch(apiUrl('/api/v1/auth/verify'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  } catch {
    return { ok: false, status: 0, data: { error: 'Нет сети' } };
  }
  const raw = await parseJsonUnknown(r);
  const data = normalizeVerifyPayload(raw);
  if (!data && !r.ok) {
    return {
      ok: false,
      status: r.status,
      data: { error: humanHttpError(r.status) },
    };
  }
  return { ok: r.ok, status: r.status, data };
}

/**
 * Шаг 1: проверка email — существующий аккаунт сразу получает JWT.
 */
export async function requestAuthByEmail(
  email: string
): Promise<{ ok: boolean; status: number; data: AuthEmailJson | null }> {
  let result = await fetchAuthEmailOnce(email);
  /* Повтор только если аккаунт есть, но JWT не распарсился — не при входе по коду из письма (codeSent). */
  const broken =
    result.ok &&
    result.data?.accountExists === true &&
    typeof result.data?.accessToken !== 'string' &&
    result.data?.codeSent !== true;
  if (broken) {
    await new Promise((res) => setTimeout(res, 350));
    result = await fetchAuthEmailOnce(email);
  }
  return result;
}

/**
 * Регистрация по email (с кодом из письма, если на сервере не включён skip).
 */
export async function requestRegisterByEmail(payload: {
  email: string;
  firstName: string;
  lastName?: string;
  username: string;
  code?: string;
}): Promise<{ ok: boolean; status: number; data: RegisterJson | null }> {
  const email = normalizeEmail(payload.email) ?? payload.email;
  const codeTrim = payload.code?.trim();
  let r: Response;
  try {
    r = await fetch(apiUrl('/api/v1/auth/register'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        firstName: payload.firstName,
        lastName: payload.lastName,
        username: payload.username,
        ...(codeTrim ? { code: codeTrim } : {}),
      }),
    });
  } catch {
    return { ok: false, status: 0, data: { error: 'Нет сети' } };
  }
  const raw = await parseJsonUnknown(r);
  const data = normalizeRegisterPayload(raw);
  if (!data && !r.ok) {
    return {
      ok: false,
      status: r.status,
      data: { error: humanHttpError(r.status) },
    };
  }
  return { ok: r.ok, status: r.status, data };
}
