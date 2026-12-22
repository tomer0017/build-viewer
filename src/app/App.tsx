import { Component, lazy, Suspense, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation, withTranslation, type WithTranslation } from 'react-i18next';
import { Button } from '../components/ui.tsx';
import { LibraryPage } from '../features/library/LibraryPage.tsx';
import { useLibrary } from './library-store.ts';
import { reportProblem } from './report.ts';
import { useRoute } from './router.ts';
import { useToast } from './toast-store.ts';

// Opening the library should not wait for the viewer.
const Workspace = lazy(() => import('../features/workspace/Workspace.tsx').then((m) => ({ default: m.Workspace })));

class CrashGuard extends Component<WithTranslation & { children: ReactNode }, { crashed: boolean }> {
  override state = { crashed: false };
  static getDerivedStateFromError() { return { crashed: true }; }
  override componentDidCatch(error: Error, info: ErrorInfo) { reportProblem('interface_crash'); console.error(error, info.componentStack); }
  override render() {
    const { t, children } = this.props;
    if (!this.state.crashed) return children;
    return <main className="not-here" role="alert"><h1>{t('crash.title')}</h1><p>{t('crash.text')}</p><Button look="primary" onClick={() => location.assign('/')}>{t('crash.reload')}</Button></main>;
  }
}
const Guard = withTranslation()(CrashGuard);

function Toast() {
  const { toast, hide } = useToast();
  return (
    <div className="toast-area" role="status" aria-live="polite">
      {toast && (
        <div className="toast" key={toast.id}>
          <span>{toast.text}</span>
          {toast.action && <Button onClick={() => { toast.action!.run(); hide(); }}>{toast.action.label}</Button>}
        </div>
      )}
    </div>
  );
}

function Loading() {
  const { t } = useTranslation();
  return <main className="not-here" role="status"><p>{t('common.loading')}</p></main>;
}

export function App() {
  const route = useRoute();
  const loaded = useLibrary((s) => s.loaded);
  useEffect(() => { void useLibrary.getState().load(); }, []);
  return (
    <Guard>
      {route.page === 'library' ? <LibraryPage /> : loaded ? <Suspense fallback={<Loading />}><Workspace route={route} /></Suspense> : <Loading />}
      <Toast />
    </Guard>
  );
}
