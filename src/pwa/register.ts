import { create } from 'zustand';

interface PwaState {
  /** A newer version is downloaded and waiting. It never takes over in the middle of work. */
  waiting: ServiceWorker | null;
  offlineReady: boolean;
}
export const usePwa = create<PwaState>(() => ({ waiting: null, offlineReady: false }));

export function startServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  let switching = false;
  const first = navigator.serviceWorker.controller === null;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (switching) location.reload(); });
  usePwa.subscribe((s, before) => { if (before.waiting && !s.waiting) switching = true; });

  const start = async () => {
    const registration = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
    const check = () => { if (registration.waiting && navigator.serviceWorker.controller) usePwa.setState({ waiting: registration.waiting }); };
    check();
    registration.addEventListener('updatefound', () => {
      const incoming = registration.installing;
      incoming?.addEventListener('statechange', () => {
        if (incoming.state === 'installed') check();
        if (incoming.state === 'activated' && first) usePwa.setState({ offlineReady: true });
      });
    });
    // A tablet may keep the app open for weeks.
    setInterval(() => void registration.update().catch(() => undefined), 6 * 60 * 60 * 1000);
  };
  // After the first screen: caching the app must not compete with showing it.
  const later = () => void start().catch(() => undefined);
  if (document.readyState === 'complete') setTimeout(later, 1500); else window.addEventListener('load', () => setTimeout(later, 1500));
}

export function switchToNewVersion(): void {
  const { waiting } = usePwa.getState();
  usePwa.setState({ waiting: null });
  waiting?.postMessage('switch');
}
