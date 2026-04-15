import { useState, useRef, useEffect } from 'react';
import { EmailCodeSpamNotice } from './EmailCodeSpamNotice';

type Props = {
  email: string;
  /** Вход в существующий аккаунт по коду из письма. */
  flow?: 'login';
  onSubmit: (code: string) => void;
  onResend: () => void;
  isLoading?: boolean;
};

export function EmailVerifyForm({
  email,
  flow = 'login',
  onSubmit,
  onResend,
  isLoading = false,
}: Props) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => inputRef.current?.focus(), 200);
    return () => window.clearTimeout(t);
  }, []);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const c = code.replace(/\D/g, '').trim();
    if (c.length < 6) {
      setError('Введите 6 цифр кода из письма');
      inputRef.current?.focus();
      return;
    }
    setError('');
    onSubmit(c.slice(0, 6));
  };

  const title = flow === 'login' ? 'Подтвердите вход' : 'Код из письма';
  const hint =
    flow === 'login' ? (
      <>
        На адрес <strong>{email}</strong> отправлен код для входа в аккаунт. Введите
        шесть цифр из письма (код действует 10&nbsp;минут).
      </>
    ) : (
      <>
        Мы отправили код на <strong>{email}</strong>. Введите его ниже (действует
        10&nbsp;минут).
      </>
    );

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <h2 className="auth-step-title">{title}</h2>
      <p className="auth-step-hint">{hint}</p>
      <EmailCodeSpamNotice className="auth-spam-notice--compact" />

      <div className="auth-input-wrap">
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          className="auth-input"
          placeholder="000000"
          value={code}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '').slice(0, 6);
            setCode(v);
            if (error) setError('');
          }}
          disabled={isLoading}
          maxLength={6}
          spellCheck={false}
          aria-label="Код из письма"
        />
        {error ? <div className="auth-error">{error}</div> : null}
      </div>

      <button
        type="submit"
        className="auth-btn auth-btn--primary"
        disabled={isLoading}
      >
        {isLoading ? 'Проверка…' : 'Продолжить'}
      </button>

      <button
        type="button"
        className="auth-btn auth-btn--secondary"
        style={{ marginTop: 10, width: '100%' }}
        disabled={isLoading}
        onClick={() => {
          setError('');
          onResend();
        }}
      >
        Отправить код снова
      </button>
    </form>
  );
}
