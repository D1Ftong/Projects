/**
 * Тег / логин (@username): латиница (A–Z, a–z), цифры, безопасные знаки `.` `_` `-`.
 * Без пробелов и кавычек. SQL-инъекции отсекаются параметризованными запросами;
 * набор символов ограничен дополнительно.
 *
 * **Регистр:** в API и в БД сохраняется та строка, которую ввёл пользователь
 * (например `ADmin` и `admin` — разные отображения, но один и тот же `usernameKey`).
 *
 * Уникальность и индекс `usersByUsername` — без учёта регистра (см. `usernameKey`).
 */
export const USERNAME_REGEX = /^[a-zA-Z0-9._-]{5,32}$/;

/** Удалить из ввода всё, кроме разрешённых символов логина. */
export const USERNAME_STRIP_PATTERN = /[^a-zA-Z0-9._-]/g;

export function isValidUsername(s: string): boolean {
  const t = s.trim();
  return USERNAME_REGEX.test(t);
}

/** Ключ для индекса и сравнения «уже занят» (нижний регистр). */
export function usernameKey(s: string): string {
  return s.trim().toLowerCase();
}
