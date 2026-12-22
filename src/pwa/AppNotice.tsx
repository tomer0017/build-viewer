import { RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLibrary } from '../app/library-store.ts';
import { Button, IconButton } from '../components/ui.tsx';
import { switchToNewVersion, usePwa } from './register.ts';

const KEY = 'buildartlab.install-hint';
const onApple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const seen = () => { try { return localStorage.getItem(KEY) !== null; } catch { return true; } };

/** Shown only in the library, where nothing is being worked on. */
export function AppNotice() {
  const { t } = useTranslation();
  const { waiting, offlineReady } = usePwa();
  const hasPlans = useLibrary((s) => s.documents.length > 0);
  const [closed, setClosed] = useState(seen);
  if (waiting) {
    return <div className="app-notice" role="status"><span className="grow">{t('pwa.update')}</span><Button look="primary" icon={RefreshCw} onClick={switchToNewVersion}>{t('pwa.updateNow')}</Button></div>;
  }
  // Safari clears the storage of sites left unused for a week, but not of apps on the Home Screen.
  if (onApple && !installed && hasPlans && !closed) {
    return (
      <div className="app-notice" role="status">
        <span className="grow">{t('pwa.install')}</span>
        <IconButton icon={X} label={t('common.close')} onClick={() => { setClosed(true); try { localStorage.setItem(KEY, '1'); } catch { /* asked again next time */ } }} />
      </div>
    );
  }
  if (offlineReady) return <div className="app-notice" role="status"><span className="grow">{t('pwa.offline')}</span><IconButton icon={X} label={t('common.close')} onClick={() => usePwa.setState({ offlineReady: false })} /></div>;
  return null;
}
