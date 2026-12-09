import { useState } from 'preact/hooks';
import { api, ApiError } from '../api';
import { t } from '../i18n';

const MIN = 8;

export function Auth({ setup, onDone }: { setup: boolean; onDone: () => Promise<void> }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: Event) {
    e.preventDefault();
    setError(null);
    if (setup) {
      if (password.length < MIN) return setError(t('auth.passwordShort', { min: MIN }));
      if (password !== repeat) return setError(t('auth.passwordMismatch'));
    }
    setBusy(true);
    try {
      await api(setup ? '/api/auth/setup' : '/api/auth/login', { method: 'POST', body: { username, password } });
      await onDone();
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      setError(status === 429 ? t('auth.locked') : status === 401 ? t('auth.invalid') : t('common.error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form class="auth card" onSubmit={submit}>
      <h1>{t('app.title')}</h1>
      <h2>{setup ? t('auth.setupTitle') : t('auth.loginTitle')}</h2>
      {setup && <p class="muted">{t('auth.setupHint')}</p>}
      <label>
        {t('auth.username')}
        <input autocomplete="username" value={username} onInput={(e) => setUsername(e.currentTarget.value)} required />
      </label>
      <label>
        {t('auth.password')}
        <input
          type="password"
          autocomplete={setup ? 'new-password' : 'current-password'}
          value={password}
          onInput={(e) => setPassword(e.currentTarget.value)}
          required
        />
      </label>
      {setup && (
        <label>
          {t('auth.passwordRepeat')}
          <input type="password" autocomplete="new-password" value={repeat} onInput={(e) => setRepeat(e.currentTarget.value)} required />
        </label>
      )}
      {error && <p class="error">{error}</p>}
      <button class="primary" disabled={busy}>
        {setup ? t('auth.create') : t('auth.login')}
      </button>
      {!setup && (
        <p class="hint">
          {t('auth.forgot')} <code>npm run reset-password</code>
        </p>
      )}
    </form>
  );
}
