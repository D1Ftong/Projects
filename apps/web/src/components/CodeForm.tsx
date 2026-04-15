import { useState, useRef, useEffect } from 'react';
import { EmailCodeSpamNotice } from './EmailCodeSpamNotice';

interface CodeFormProps {
  email: string;
  onSubmit: (code: string) => void;
  isLoading?: boolean;
  serverError?: string;
  initialCode?: string;
}

export function CodeForm({ email, onSubmit, isLoading = false, serverError = '', initialCode = '' }: CodeFormProps) {
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState('');
  const codeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (codeInputRef.current) {
        codeInputRef.current.focus();
      }
    }, 300);
    return () => clearTimeout(timer);
  }, []);

  const validateCode = (value: string): boolean => {
    return value.length === 6 && /^\d{6}$/.test(value);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value.replace(/\D/g, '').slice(0, 6);
    setCode(value);
    
    if (error || serverError) {
      setError('');
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!code) {
      setError('Введите код');
      codeInputRef.current?.focus();
      return;
    }

    if (!validateCode(code)) {
      setError('Код должен состоять из 6 цифр');
      codeInputRef.current?.focus();
      return;
    }

    onSubmit(code);
  };

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <h2 className="auth-step-title">Подтверждение кода</h2>
      <p className="auth-step-hint">Код отправлен на {email}</p>
      <EmailCodeSpamNotice className="auth-spam-notice--compact" />

      <div className="auth-input-wrap">
        <label className="auth-label">Код подтверждения</label>
        <input
          ref={codeInputRef}
          type="text"
          className="auth-input"
          placeholder="000000"
          value={code}
          onChange={handleChange}
          disabled={isLoading}
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          spellCheck={false}
          maxLength={6}
        />
        <div className="auth-hint">6 цифр</div>
      </div>

      {(error || serverError) && <div className="auth-error">{error || serverError}</div>}

      <button 
        type="submit" 
        className="auth-btn auth-btn--primary"
        disabled={isLoading}
      >
        {isLoading ? 'Проверка...' : 'Подтвердить код'}
      </button>
    </form>
  );
}
