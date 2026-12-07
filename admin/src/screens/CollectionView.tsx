import { useEffect, useState } from 'preact/hooks';
import { api, uploadBatch, type Collection, type Photo, type UploadResult } from '../api';
import { t } from '../i18n';
import { go } from '../router';

const BATCH = 5;

export function CollectionView({ id }: { id: string }) {
  const [col, setCol] = useState<Collection | null>(null);
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);

  async function load() {
    try {
      const all = await api<Collection[]>('/api/collections');
      const c = all.find((x) => x.id === id) ?? null;
      if (!c) return go('/');
      setCol(c);
      setPhotos(await api<Photo[]>(`/api/collections/${id}/photos`));
    } catch {
      setError(t('common.error'));
    }
  }
  useEffect(() => {
    load();
  }, [id]);

  async function upload(files: File[]) {
    if (!files.length) return;
    setError(null);
    setResult(null);
    const total = files.reduce((n, f) => n + f.size, 0) || 1;
    let done = 0;
    const sum: UploadResult = { imported: 0, duplicates: 0, rejected: [] };
    setProgress(0);
    try {
      for (let i = 0; i < files.length; i += BATCH) {
        const batch = files.slice(i, i + BATCH);
        const size = batch.reduce((n, f) => n + f.size, 0);
        const r = await uploadBatch(id, batch, (loaded) => setProgress(Math.min(99, Math.round(((done + loaded) / total) * 100))));
        done += size;
        sum.imported += r.imported;
        sum.duplicates += r.duplicates;
        sum.rejected.push(...r.rejected);
      }
      setResult(sum);
    } catch {
      setError(t('common.error'));
      setResult(sum);
    } finally {
      setProgress(null);
      load();
    }
  }

  async function rename() {
    const name = prompt(t('collection.rename'), col?.name ?? '');
    if (!name || !name.trim()) return;
    await api(`/api/collections/${id}`, { method: 'PATCH', body: { name } }).catch(() => setError(t('common.error')));
    load();
  }

  async function remove() {
    if (!col) return;
    const { orphans } = await api<{ orphans: number }>(`/api/collections/${id}/delete-preview`);
    if (!confirm(t('collection.deleteConfirm', { name: col.name, orphans }))) return;
    await api(`/api/collections/${id}`, { method: 'DELETE' });
    go('/');
  }

  if (!col || !photos) return <p class="muted">{error ?? t('common.loading')}</p>;
  return (
    <section>
      <a href="#/" class="back">
        ← {t('common.back')}
      </a>
      <div class="row between">
        <h2>{col.name}</h2>
        <div class="row gap">
          <button onClick={rename}>{t('collection.rename')}</button>
          <button class="danger" onClick={remove}>
            {t('common.delete')}
          </button>
        </div>
      </div>

      <label class={`upload card${progress !== null ? ' busy' : ''}`}>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={progress !== null}
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            upload(files);
          }}
        />
        {progress !== null ? t('collection.uploading', { percent: progress }) : '＋ ' + t('collection.upload')}
      </label>
      {progress !== null && (
        <div class="progress">
          <div style={{ width: `${progress}%` }} />
        </div>
      )}
      {error && <p class="error">{error}</p>}
      {result && (
        <div class="card small">
          <p>{t('collection.uploadResult', { imported: result.imported, duplicates: result.duplicates })}</p>
          {result.rejected.map((r) => (
            <p class="error">
              {t(r.reason === 'too_large' ? 'collection.rejectedTooLarge' : 'collection.rejectedUnsupported', { name: r.name })}
            </p>
          ))}
        </div>
      )}

      {photos.length === 0 && <p class="muted">{t('collection.noPhotos')}</p>}
      <div class="grid">
        {photos.map((p) => (
          <a key={p.id} href={`#/p/${p.id}`} class="thumb">
            <img src={`/admin/thumb/${p.id}`} alt={p.originalName} loading="lazy" />
          </a>
        ))}
      </div>
    </section>
  );
}
