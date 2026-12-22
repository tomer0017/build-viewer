import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-700.css';
import '@fontsource/ibm-plex-sans/cyrillic-400.css';
import '@fontsource/ibm-plex-sans/cyrillic-600.css';
import '@fontsource/ibm-plex-sans/cyrillic-700.css';
import '@fontsource/ibm-plex-sans-hebrew/hebrew-400.css';
import '@fontsource/ibm-plex-sans-hebrew/hebrew-600.css';
import '@fontsource/ibm-plex-sans-hebrew/hebrew-700.css';
import './styles/base.css';
import './styles/controls.css';
import './styles/library.css';
import './styles/workspace.css';
import './i18n/index.ts';
import { App } from './app/App.tsx';
import { startServiceWorker } from './pwa/register.ts';

// The server was updated while this page was open, and a part it needs now is gone: start again with the new version.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('buildartlab.reloaded') ?? 0);
  if (Date.now() - last < 60_000) return;
  sessionStorage.setItem('buildartlab.reloaded', String(Date.now()));
  event.preventDefault();
  location.reload();
});

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
startServiceWorker();
