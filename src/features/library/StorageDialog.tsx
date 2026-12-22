import { ShieldCheck, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatBytes } from '../../app/format.ts';
import { useLibrary } from '../../app/library-store.ts';
import { Button, Dialog, IconButton, Original, Progress } from '../../components/ui.tsx';
import { keepStorage, storageState, type StorageState } from '../../storage/library.ts';
import type { DocumentRecord } from '../../storage/types.ts';

export function StorageDialog({ onClose, onDelete }: { onClose: () => void; onDelete: (document: DocumentRecord) => void }) {
  const { t, i18n } = useTranslation();
  const documents = useLibrary((s) => s.documents);
  const [state, setState] = useState<StorageState | null>(null);
  const [asked, setAsked] = useState(false);
  useEffect(() => { let gone = false; void storageState(documents).then((s) => { if (!gone) setState(s); }); return () => { gone = true; }; }, [documents, asked]);
  const size = (bytes: number) => formatBytes(bytes, i18n.language);
  const sorted = state ? [...documents].sort((a, b) => (state.perDocument.get(b.id) ?? 0) - (state.perDocument.get(a.id) ?? 0)) : [];

  return (
    <Dialog title={t('storage.title')} onClose={onClose}>
      <div className="stack">
        <p>{t('storage.explain')}</p>
        {state && (
          <>
            <p className="storage-sum">{state.quota ? t('storage.usedOf', { used: size(state.used), total: size(state.quota) }) : t('storage.used', { used: size(state.used) })}</p>
            {state.quota && <Progress value={state.used / state.quota} label={t('storage.title')} />}
            {state.persistent
              ? <p className="good"><ShieldCheck aria-hidden size={22} /> {t('storage.persistent')}</p>
              : <><p className="hint">{t('storage.notPersistent')}</p><Button icon={ShieldCheck} onClick={() => void keepStorage().then(() => setAsked((n) => !n))}>{t('storage.protect')}</Button></>}
            <ul className="storage-list">
              {sorted.map((d) => (
                <li key={d.id}>
                  <span className="grow"><Original>{d.displayName}</Original></span>
                  <span className="amount">{size(state.perDocument.get(d.id) ?? d.size)}</span>
                  <IconButton icon={Trash2} label={t('storage.delete', { name: d.displayName })} onClick={() => onDelete(d)} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Dialog>
  );
}
