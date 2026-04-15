import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import '../styles.css';
import './app-ui.css';

type BootFallbackState = {
  hasError: boolean;
  message: string;
  stack: string;
};

class BootFallbackBoundary extends React.Component<React.PropsWithChildren, BootFallbackState> {
  constructor(props: React.PropsWithChildren) {
    super(props);
    this.state = { hasError: false, message: '', stack: '' };
  }

  static getDerivedStateFromError(err: unknown): BootFallbackState {
    const text = err instanceof Error ? err.message : String(err ?? 'unknown error');
    const stack = err instanceof Error && typeof err.stack === 'string' ? err.stack : '';
    return { hasError: true, message: text, stack };
  }

  componentDidCatch(error: unknown): void {
    console.error('[boot] render crash', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          padding: '24px',
          color: '#e2e8f0',
          background:
            'radial-gradient(1200px 800px at 20% 20%, #0f172a 0%, #020617 60%, #000814 100%)',
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
          textAlign: 'center',
        }}
      >
        <div>
          <h1 style={{ margin: 0, marginBottom: 10, fontSize: 22 }}>Приложение перезапускается</h1>
          <p style={{ margin: 0, marginBottom: 14, opacity: 0.82 }}>
            Обнаружена ошибка интерфейса. Обновите страницу, чтобы восстановить сессию.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              border: '1px solid rgba(148,163,184,0.4)',
              borderRadius: 10,
              padding: '10px 14px',
              background: 'rgba(15,23,42,0.7)',
              color: '#e2e8f0',
              cursor: 'pointer',
            }}
          >
            Обновить страницу
          </button>
          <p style={{ marginTop: 12, opacity: 0.55, fontSize: 12 }}>
            {this.state.message ? `Причина: ${this.state.message}` : ''}
          </p>
          <pre
            style={{
              marginTop: 8,
              maxWidth: 760,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              textAlign: 'left',
              fontSize: 11,
              opacity: 0.45,
            }}
          >
            {this.state.stack}
          </pre>
        </div>
      </div>
    );
  }
}

window.addEventListener('error', (ev) => {
  console.error('[boot] window error', ev.error ?? ev.message);
});
window.addEventListener('unhandledrejection', (ev) => {
  console.error('[boot] unhandled rejection', ev.reason);
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BootFallbackBoundary>
      <App />
    </BootFallbackBoundary>
  </React.StrictMode>
);
