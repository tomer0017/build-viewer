import { useSyncExternalStore } from 'react';

export type Mode = 'model' | 'sheet' | 'split';
export type Route =
  | { page: 'library' }
  /** `other` is what fills the second half: a drawing beside a model, or a model beside a drawing. */
  | { page: 'view'; id: string; mode: Mode | null; other: string | null };

const MODES: readonly string[] = ['model', 'sheet', 'split'];
const ID = /^[0-9a-f-]{8,40}$/i;

export function parseRoute(path: string, search: string): Route {
  const match = /^\/view\/([^/]+)\/?$/.exec(path);
  if (!match || !ID.test(match[1])) return { page: 'library' };
  const query = new URLSearchParams(search);
  const [mode, other] = [query.get('mode'), query.get('with')];
  return { page: 'view', id: match[1], mode: mode && MODES.includes(mode) ? (mode as Mode) : null, other: other && ID.test(other) ? other : null };
}

export function viewPath(id: string, options: { mode?: Mode | null; other?: string | null } = {}): string {
  const query = new URLSearchParams();
  if (options.mode) query.set('mode', options.mode);
  if (options.other) query.set('with', options.other);
  const text = query.toString();
  return `/view/${id}${text ? `?${text}` : ''}`;
}

const listeners = new Set<() => void>();
let current = parseRoute(location.pathname, location.search);
let address = location.pathname + location.search;

function refresh() {
  const now = location.pathname + location.search;
  if (now === address) return;
  address = now;
  current = parseRoute(location.pathname, location.search);
  for (const listener of listeners) listener();
}
window.addEventListener('popstate', refresh);

export function navigate(path: string, options: { replace?: boolean } = {}): void {
  if (path === address) return;
  history[options.replace ? 'replaceState' : 'pushState'](null, '', path);
  refresh();
}

export function useRoute(): Route {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => current);
}
