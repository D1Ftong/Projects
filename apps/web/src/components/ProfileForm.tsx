import { useState } from 'react';
import {
  USERNAME_STRIP_PATTERN,
  isValidUsername,
} from '@messenger/shared';
import { EmailCodeSpamNotice } from './EmailCodeSpamNotice';

interface ProfileFormProps {
  email: string;
  onSubmit: (
    firstName: string,
    lastName: string,
    username: string,
    verificationCode?: string,
  ) => void;
  isLoading?: boolean;
  serverError?: string;
  /** Письмо с кодом уже отправлено на email — поле кода обязательно. */
  requireVerificationCode?: boolean;
  onResendVerificationCode?: () => void;
}

export function ProfileForm({
  email,
  onSubmit,
  isLoading = false,
  serverError = '',
  requireVerificationCode = false,
  onResendVerificationCode,
}: ProfileFormProps) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [error, setError] = useState('');

  /** Совпадает с API: 5–32 символа, латиница, цифры, . _ - */
  const validateForm = (): boolean => {
    if (!firstName.trim()) {
      setError('Введите имя');
      return false;
    }
    if (!username.trim()) {
      setError('Введите имя пользователя');
      return false;
    }
    const u = username.trim();
    if (!isValidUsername(u)) {
      setError(
        'Логин: 5–32 символа, латиница (A–Z, a–z), цифры и знаки . _ -',
      );
      return false;
    }
    if (requireVerificationCode) {
      const c = verificationCode.replace(/\D/g, '').trim();
      if (c.length < 6) {
        setError('Введите 6 цифр кода из письма');
        return false;
      }
    }
    return true;
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    
    if (!validateForm()) {
      return;
    }

    const codeDigits = requireVerificationCode
      ? verificationCode.replace(/\D/g, '').slice(0, 6)
      : undefined;
    onSubmit(firstName.trim(), lastName.trim(), username.trim(), codeDigits);
  };

  const handleChange = () => {
    if (error || serverError) {
      setError('');
    }
  };

  return (
    <form className="auth-form profile-form" onSubmit={handleSubmit}>
      <h2 className="auth-step-title">Настройка профиля</h2>
      <p className="auth-step-hint">{email}</p>
      
      <div className="auth-input-wrap">
        <label className="auth-label">Имя (обязательно)</label>
        <input
          type="text"
          className="auth-input"
          placeholder="Иван"
          value={firstName}
          onChange={(e) => {
            setFirstName(e.target.value);
            handleChange();
          }}
          disabled={isLoading}
          required
        />
      </div>

      <div className="auth-input-wrap">
        <label className="auth-label">Фамилия</label>
        <input
          type="text"
          className="auth-input"
          placeholder="Петров"
          value={lastName}
          onChange={(e) => {
            setLastName(e.target.value);
            handleChange();
          }}
          disabled={isLoading}
        />
      </div>

      <div className="auth-input-wrap">
        <label className="auth-label">Имя пользователя (обязательно)</label>
        <div className="auth-tag-input">
          <span className="auth-tag-prefix">@</span>
          <input
            type="text"
            className="auth-input"
            placeholder="username"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value.replace(USERNAME_STRIP_PATTERN, ''));
              handleChange();
            }}
            disabled={isLoading}
            maxLength={32}
            required
          />
        </div>
        <div className="auth-hint">
          5–32 символа: латиница (A–Z, a–z), цифры, точка, дефис и подчёркивание
        </div>
      </div>

      {requireVerificationCode ? (
        <div className="auth-input-wrap">
          <label className="auth-label">Код из письма</label>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            className="auth-input"
            placeholder="000000"
            value={verificationCode}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 6);
              setVerificationCode(v);
              if (error || serverError) setError('');
            }}
            disabled={isLoading}
            maxLength={6}
            spellCheck={false}
            aria-label="Код подтверждения из письма"
          />
          <div className="auth-hint">Код из письма, отправленного на {email}</div>
          <EmailCodeSpamNotice />
          {typeof onResendVerificationCode === 'function' ? (
            <button
              type="button"
              className="auth-btn auth-btn--secondary"
              style={{ marginTop: 10, width: '100%' }}
              disabled={isLoading}
              onClick={() => {
                setError('');
                onResendVerificationCode();
              }}
            >
              Отправить код снова
            </button>
          ) : null}
        </div>
      ) : null}

      {(error || serverError) && <div className="auth-error">{error || serverError}</div>}

      <button 
        type="submit" 
        className="auth-btn auth-btn--primary"
        disabled={isLoading}
      >
        {isLoading ? 'Регистрация...' : 'Создать профиль'}
      </button>
    </form>
  );
}
