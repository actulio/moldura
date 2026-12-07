import { useEffect, useState } from 'preact/hooks';
import { api, type Collection } from '../api';
import { t } from '../i18n';

export function Collections() {
  const [list, setList] = useState<Collection[] | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = () =>
    api<Collection[]>('/api/collections')
      .then(setList)
      .catch(() => setError(t('common.error')));
  useEffect(() => {
    load();
  }, []);

  async function run(p: Promise<unknown>) {
    setError(null);
    try {
      await p;
    } catch {
      setError(t('common.error'));
    }
    await load();
  }

  async function create(e: Event) {
    e.preventDefault();
    if (!name.trim()) return;
    await run(api('/api/collections', { method: 'POST', body: { name } }));
    setName('');
  }

  if (!list) return <p class="muted">{t('common.loading')}</p>;
  return (
    <section>
      <div class="row between">
        <h2>{t('collections.title')}</h2>
        <div class="row gap">
          <button onClick={() => run(api('/api/collections/all', { method: 'POST', body: { enabled: true } }))}>
            {t('collections.all')}
          </button>
          <button onClick={() => run(api('/api/collections/all', { method: 'POST', body: { enabled: false } }))}>
            {t('collections.none')}
          </button>
        </div>
      </div>
      {error && <p class="error">{error}</p>}
      {list.length === 0 && <p class="muted">{t('collections.empty')}</p>}
      <ul class="list">
        {list.map((c) => (
          <li key={c.id} class="card row between">
            <a class="grow" href={`#/c/${c.id}`}>
              <strong>{c.name}</strong>
              <span class="muted small"> · {t('collections.photos', { count: c.photoCount })}</span>
            </a>
            <label class="switch" title={t('collections.inSlideshow')}>
              <input
                type="checkbox"
                checked={c.enabled}
                aria-label={t('collections.inSlideshow')}
                onChange={(e) =>
                  run(api(`/api/collections/${c.id}`, { method: 'PATCH', body: { enabled: e.currentTarget.checked } }))
                }
              />
              <span />
            </label>
          </li>
        ))}
      </ul>
      <form class="card row gap" onSubmit={create}>
        <input
          class="grow"
          placeholder={t('collections.namePlaceholder')}
          value={name}
          maxLength={100}
          onInput={(e) => setName(e.currentTarget.value)}
        />
        <button class="primary">{t('collections.create')}</button>
      </form>
    </section>
  );
}
