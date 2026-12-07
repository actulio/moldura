import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import { signal } from '@preact/signals';
import { api, loggedIn } from './api';
import { t, lang, setLang } from './i18n';
import { Auth } from './screens/Auth';
import { Collections } from './screens/Collections';
import { CollectionView } from './screens/CollectionView';
import { PhotoDetail } from './screens/PhotoDetail';
import { SettingsScreen } from './screens/Settings';
import { FrameLink } from './screens/FrameLink';
import { route } from './router';
import './styles.css';

const needsSetup = signal(false);

async function refreshStatus() {
  const s = await api<{ needsSetup: boolean; loggedIn: boolean }>('/api/auth/status');
  needsSetup.value = s.needsSetup;
  loggedIn.value = s.loggedIn;
}

function Screen() {
  const r = route.value;
  let m: RegExpMatchArray | null;
  if ((m = r.match(/^\/c\/([0-9a-f]+)$/))) return <CollectionView id={m[1]} />;
  if ((m = r.match(/^\/p\/([0-9a-f]+)$/))) return <PhotoDetail id={m[1]} />;
  if (r === '/settings') return <SettingsScreen />;
  if (r === '/frame') return <FrameLink />;
  return <Collections />;
}

function App() {
  useEffect(() => {
    document.documentElement.lang = lang.value;
    refreshStatus().catch(() => (loggedIn.value = false));
  }, []);

  if (loggedIn.value === null) return <div class="center muted">{t('common.loading')}</div>;
  if (!loggedIn.value) return <Auth setup={needsSetup.value} onDone={refreshStatus} />;

  const r = route.value;
  const tab = (path: string, label: string) => (
    <a href={`#${path}`} class={r === path || (path === '/' && /^\/(c|p)\//.test(r)) ? 'active' : ''}>
      {label}
    </a>
  );
  return (
    <div class="app">
      <header>
        <h1>{t('app.title')}</h1>
        <div class="header-actions">
          <button class="link" onClick={() => setLang(lang.value === 'pt' ? 'en' : 'pt')}>
            {lang.value === 'pt' ? 'EN' : 'PT'}
          </button>
          <button
            class="link"
            onClick={async () => {
              await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
              loggedIn.value = false;
            }}
          >
            {t('auth.logout')}
          </button>
        </div>
      </header>
      <nav>
        {tab('/', t('nav.collections'))}
        {tab('/settings', t('nav.settings'))}
        {tab('/frame', t('nav.frame'))}
      </nav>
      <main>
        <Screen />
      </main>
    </div>
  );
}

render(<App />, document.getElementById('app')!);
