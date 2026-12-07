import { useEffect, useState } from 'preact/hooks';
import { api, type Collection, type Photo } from '../api';
import { t, lang } from '../i18n';

function formatDate(takenAt: string | null): string {
  if (!takenAt) return t('photo.unknown');
  const [y, m, d] = takenAt.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(lang.value === 'pt' ? 'pt-BR' : 'en', { dateStyle: 'long' });
}

function formatPlace(p: Photo): string {
  if (!p.countryCode) return p.city ?? t('photo.unknown');
  const country = new Intl.DisplayNames([lang.value === 'pt' ? 'pt-BR' : 'en'], { type: 'region' }).of(p.countryCode);
  return p.city ? `${p.city}, ${country}` : country ?? p.countryCode;
}

export function PhotoDetail({ id }: { id: string }) {
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [cols, setCols] = useState<Collection[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      setPhoto(await api<Photo>(`/api/photos/${id}`));
      setCols(await api<Collection[]>('/api/collections'));
    } catch {
      setError(t('common.error'));
    }
  }
  useEffect(() => {
    load();
  }, [id]);

  async function toggle(cid: string, on: boolean) {
    await api(`/api/photos/${id}/collections/${cid}`, { method: on ? 'PUT' : 'DELETE' }).catch(() => setError(t('common.error')));
    load();
  }

  async function remove() {
    if (!confirm(t('photo.deleteConfirm'))) return;
    await api(`/api/photos/${id}`, { method: 'DELETE' });
    history.back();
  }

  if (!photo) return <p class="muted">{error ?? t('common.loading')}</p>;
  return (
    <section>
      <a href="#" class="back" onClick={(e) => (e.preventDefault(), history.back())}>
        ← {t('common.back')}
      </a>
      <h2>{t('photo.title')}</h2>
      <img class="detail" src={`/admin/thumb/${photo.id}`} alt={photo.originalName} />
      <dl class="card">
        <dt>{t('photo.date')}</dt>
        <dd>{formatDate(photo.takenAt)}</dd>
        <dt>{t('photo.place')}</dt>
        <dd>{formatPlace(photo)}</dd>
      </dl>
      <h3>{t('photo.collections')}</h3>
      <ul class="list">
        {cols.map((c) => (
          <li key={c.id} class="card row between">
            <span>{c.name}</span>
            <input
              type="checkbox"
              checked={photo.collectionIds?.includes(c.id)}
              onChange={(e) => toggle(c.id, e.currentTarget.checked)}
            />
          </li>
        ))}
      </ul>
      {error && <p class="error">{error}</p>}
      <button class="danger" onClick={remove}>
        {t('photo.delete')}
      </button>
    </section>
  );
}
