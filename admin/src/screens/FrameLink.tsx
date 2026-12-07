import { useEffect, useState } from 'preact/hooks';
import QRCode from 'qrcode';
import { api } from '../api';
import { t } from '../i18n';

export function FrameLink() {
  const [url, setUrl] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const r = await api<{ url: string }>('/api/frame-link');
      setUrl(r.url);
      setQr(await QRCode.toDataURL(r.url, { margin: 1, width: 240 }));
    } catch {
      setError(t('common.error'));
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function regenerate() {
    if (!confirm(t('frame.regenerateConfirm'))) return;
    await api('/api/frame-key/regenerate', { method: 'POST' }).catch(() => setError(t('common.error')));
    load();
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard needs https on some browsers; the link is selectable anyway */
    }
  }

  return (
    <section>
      <h2>{t('frame.title')}</h2>
      <p class="muted">{t('frame.hint')}</p>
      {error && <p class="error">{error}</p>}
      {url && (
        <div class="card center">
          {qr && <img class="qr" src={qr} alt="QR" />}
          <p class="mono">{url}</p>
          <div class="row gap center">
            <button onClick={copy}>{copied ? t('frame.copied') : t('frame.copy')}</button>
            <button class="danger" onClick={regenerate}>
              {t('frame.regenerate')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
