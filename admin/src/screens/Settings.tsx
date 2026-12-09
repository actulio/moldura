import { useEffect, useState } from 'preact/hooks';
import { api, ApiError, type Settings } from '../api';
import { t, lang, setLang, type Key } from '../i18n';

const FIELD_LABEL: Record<string, Key> = {
  secondsPerPhoto: 'settings.secondsPerPhoto',
  onTime: 'settings.onTime',
  offTime: 'settings.offTime',
};

export function SettingsScreen() {
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    api<Settings>('/api/settings').then(setS).catch(() => setMsg({ ok: false, text: t('common.error') }));
  }, []);

  async function save(patch: Partial<Settings>) {
    setMsg(null);
    try {
      setS(await api<Settings>('/api/settings', { method: 'PATCH', body: patch }));
      setMsg({ ok: true, text: t('common.saved') });
    } catch (e) {
      const field = e instanceof ApiError ? String(e.body.field ?? '') : '';
      setMsg({ ok: false, text: field ? t('settings.invalid', { field: FIELD_LABEL[field] ? t(FIELD_LABEL[field]) : field }) : t('common.error') });
    }
  }

  if (!s) return <p class="muted">{msg?.text ?? t('common.loading')}</p>;

  const radio = <K extends keyof Settings>(field: K, value: Settings[K], label: Key) => (
    <label class="radio">
      <input type="radio" checked={s[field] === value} onChange={() => save({ [field]: value } as Partial<Settings>)} />
      {t(label)}
    </label>
  );

  return (
    <section class="settings">
      <h2>{t('settings.title')}</h2>
      {msg && <p class={msg.ok ? 'ok' : 'error'}>{msg.text}</p>}

      <div class="card">
        <h3>{t('settings.schedule')}</h3>
        <label class="row between">
          {t('settings.scheduleEnabled')}
          <input type="checkbox" checked={s.scheduleEnabled} onChange={(e) => save({ scheduleEnabled: e.currentTarget.checked })} />
        </label>
        <div class="row gap">
          <label class="grow">
            {t('settings.onTime')}
            <input type="time" value={s.onTime} disabled={!s.scheduleEnabled} onChange={(e) => save({ onTime: e.currentTarget.value })} />
          </label>
          <label class="grow">
            {t('settings.offTime')}
            <input type="time" value={s.offTime} disabled={!s.scheduleEnabled} onChange={(e) => save({ offTime: e.currentTarget.value })} />
          </label>
        </div>
      </div>

      <div class="card">
        <label>
          {t('settings.secondsPerPhoto')}
          <input
            type="number"
            min={5}
            max={3600}
            step={1}
            value={s.secondsPerPhoto}
            onChange={(e) => save({ secondsPerPhoto: Number(e.currentTarget.value) })}
          />
        </label>
      </div>

      <div class="card">
        <h3>{t('settings.offScreen')}</h3>
        {radio('offScreen', 'clock', 'settings.offScreenClock')}
        {radio('offScreen', 'black', 'settings.offScreenBlack')}
      </div>

      <div class="card">
        <h3>{t('settings.orientationMode')}</h3>
        {radio('orientationMode', 'all', 'settings.orientationAll')}
        {radio('orientationMode', 'prefer', 'settings.orientationPrefer')}
        {radio('orientationMode', 'only', 'settings.orientationOnly')}
      </div>

      <div class="card">
        <h3>{t('settings.ipadApp')}</h3>
        <p class="hint">{t('settings.ipadAppHint')}</p>
        <label>
          {t('settings.lockOrientation')}
          <select value={s.lockOrientation} onChange={(e) => save({ lockOrientation: e.currentTarget.value as Settings['lockOrientation'] })}>
            <option value="none">{t('settings.lockNone')}</option>
            <option value="portrait">{t('settings.lockPortrait')}</option>
            <option value="landscape">{t('settings.lockLandscape')}</option>
          </select>
        </label>
        <label class="row between">
          {t('settings.dimWhenOff')}
          <input type="checkbox" checked={s.dimWhenOff} onChange={(e) => save({ dimWhenOff: e.currentTarget.checked })} />
        </label>
      </div>

      <div class="card">
        <h3>{t('settings.general')}</h3>
        <label class="row between">
          {t('settings.overlay')}
          <input type="checkbox" checked={s.overlay} onChange={(e) => save({ overlay: e.currentTarget.checked })} />
        </label>
        <label>
          {t('settings.overlaySize')}
          <select value={s.overlaySize} disabled={!s.overlay} onChange={(e) => save({ overlaySize: e.currentTarget.value as Settings['overlaySize'] })}>
            <option value="small">{t('settings.sizeSmall')}</option>
            <option value="medium">{t('settings.sizeMedium')}</option>
            <option value="large">{t('settings.sizeLarge')}</option>
            <option value="xlarge">{t('settings.sizeXlarge')}</option>
          </select>
        </label>
        <label>
          {t('settings.frameLang')}
          <select value={s.frameLang} onChange={(e) => save({ frameLang: e.currentTarget.value as 'pt' | 'en' })}>
            <option value="pt">Português</option>
            <option value="en">English</option>
          </select>
        </label>
        <label class="row between">
          {t('settings.keepOriginals')}
          <input type="checkbox" checked={s.keepOriginals} onChange={(e) => save({ keepOriginals: e.currentTarget.checked })} />
        </label>
        <p class="hint">{t('settings.keepOriginalsHint')}</p>
        <label>
          {t('settings.adminLang')}
          <select value={lang.value} onChange={(e) => setLang(e.currentTarget.value as 'pt' | 'en')}>
            <option value="pt">Português</option>
            <option value="en">English</option>
          </select>
        </label>
      </div>
    </section>
  );
}
