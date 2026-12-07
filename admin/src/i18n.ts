import { signal } from '@preact/signals';
import pt from './locales/pt.json';
import en from './locales/en.json';

export type Lang = 'pt' | 'en';
export type Key = keyof typeof pt;

const dicts: Record<Lang, Record<Key, string>> = { pt, en };
const STORAGE = 'moldura.lang';

function initial(): Lang {
  const saved = localStorage.getItem(STORAGE);
  if (saved === 'pt' || saved === 'en') return saved;
  return /^en/i.test(navigator.language) ? 'en' : 'pt';
}

export const lang = signal<Lang>(initial());

export function setLang(l: Lang) {
  lang.value = l;
  localStorage.setItem(STORAGE, l);
  document.documentElement.lang = l;
}

export function t(key: Key, vars?: Record<string, string | number>): string {
  let s = dicts[lang.value][key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}
