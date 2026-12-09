import { signal } from '@preact/signals';

export interface Collection {
  id: string;
  name: string;
  enabled: boolean;
  photoCount: number;
}

export interface Photo {
  id: string;
  originalName: string;
  takenAt: string | null;
  city: string | null;
  countryCode: string | null;
  orientation: 'portrait' | 'landscape' | 'square';
  collectionIds?: string[];
}

export interface Settings {
  secondsPerPhoto: number;
  scheduleEnabled: boolean;
  onTime: string;
  offTime: string;
  offScreen: 'black' | 'clock';
  orientationMode: 'all' | 'prefer' | 'only';
  overlay: boolean;
  overlaySize: 'small' | 'medium' | 'large' | 'xlarge';
  frameLang: 'pt' | 'en';
  keepOriginals: boolean;
  lockOrientation: 'none' | 'portrait' | 'landscape';
  dimWhenOff: boolean;
}

export interface UploadResult {
  imported: number;
  duplicates: number;
  rejected: { name: string; reason: 'unsupported' | 'too_large' }[];
}

export class ApiError extends Error {
  constructor(public status: number, public body: Record<string, unknown>) {
    super(`HTTP ${status}`);
  }
}

/** Flips to false on any 401 so the app shows the login screen. */
export const loggedIn = signal<boolean | null>(null);

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: init.method ?? 'GET',
    credentials: 'same-origin',
    headers: {
      'X-Moldura': '1',
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const body = res.headers.get('content-type')?.includes('application/json') ? await res.json() : {};
  if (res.status === 401 && !path.startsWith('/api/auth/')) loggedIn.value = false;
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

/** Uploads one batch with progress (fetch has no upload progress). */
export function uploadBatch(collectionId: string, files: File[], onProgress: (loaded: number) => void): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    for (const f of files) form.append('files', f, f.name);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/collections/${collectionId}/photos`);
    xhr.setRequestHeader('X-Moldura', '1');
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      if (xhr.status === 401) loggedIn.value = false;
      if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText));
      else reject(new ApiError(xhr.status, {}));
    };
    xhr.onerror = () => reject(new ApiError(0, {}));
    xhr.send(form);
  });
}
