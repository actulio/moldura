import { countryName } from './geo.js';
import type { Lang } from './settings.js';

const MONTHS: Record<Lang, string[]> = {
  pt: ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

/** Formats a naive "YYYY-MM-DDTHH:MM:SS" from its components (no timezone shift). */
export function formatDate(takenAt: string, lang: Lang): string {
  const [y, m, d] = takenAt.slice(0, 10).split('-').map(Number);
  const month = MONTHS[lang][m - 1];
  return lang === 'pt' ? `${d} de ${month} de ${y}` : `${month} ${d}, ${y}`;
}

export function formatPlace(city: string | null, countryCode: string | null, lang: Lang): string | null {
  if (!countryCode) return city;
  const country = countryName(countryCode, lang);
  return city ? `${city}, ${country}` : country;
}
