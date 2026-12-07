import { signal } from '@preact/signals';

export const route = signal(location.hash.slice(1) || '/');
window.addEventListener('hashchange', () => (route.value = location.hash.slice(1) || '/'));

export function go(path: string) {
  location.hash = path;
}
