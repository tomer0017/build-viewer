import type { ErrorCode } from '../domain/errors.ts';

const sent = new Set<string>();

/**
 * Tells our own server that something failed: a code from a fixed list and the
 * app version, nothing else. No file names, no messages, no marks, no user.
 * The server answers with an empty page and keeps one line in its log.
 */
export function reportProblem(code: ErrorCode | 'interface_crash'): void {
  if (!import.meta.env.PROD || sent.has(code) || code === 'cancelled') return;
  sent.add(code);
  try { navigator.sendBeacon?.(`/_problem?code=${code}&version=${__APP_VERSION__}`); } catch { /* reporting is optional */ }
}
