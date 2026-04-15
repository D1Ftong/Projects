import { useState, useRef, useEffect } from 'react';
import { EmailCodeSpamNotice } from './EmailCodeSpamNotice';

interface AuthFormProps {
  onSubmit: (email: string) => void;
  isLoading?: boolean;
}

export function AuthForm({ onSubmit, isLoading = false }: AuthFormProps) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (inputRef.current && !touched) {
        inputRef.current.focus();
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [touched]);

  const validateEmail = (value: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(value);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setEmail(value);
    setTouched(true);
    
    if (error) {
      setError('');
    }
  };

  const handleBlur = () => {
    if (email && !validateEmail(email)) {
      setError('Пожалуйста, введите корректный адрес электронной почты');
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    
    if (!email) {
      setError('Введите адрес электронной почты');
      inputRef.current?.focus();
      return;
    }

    if (!validateEmail(email)) {
      setError('Пожалуйста, введите корректный адрес электронной почты');
      inputRef.current?.focus();
      return;
    }

    onSubmit(email);
  };

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <h2 className="auth-step-title">Вход в Nodum</h2>
      <p className="auth-step-hint">Введите вашу электронную почту</p>
      <EmailCodeSpamNotice className="auth-spam-notice--compact" />

      <div className="auth-input-wrap">
        <input
          ref={inputRef}
          type="email"
          className="auth-input"
          placeholder="name@example.com"
          value={email}
          onChange={handleChange}
          onBlur={handleBlur}
          disabled={isLoading}
          required
          inputMode="email"
          autoComplete="email"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
        />
        {error && <div className="auth-error">{error}</div>}
      </div>

      <button 
        type="submit" 
        className="auth-btn auth-btn--primary"
        disabled={isLoading}
      >
        {isLoading ? 'Вход...' : 'Войти'}
      </button>
    </form>
  );
}
