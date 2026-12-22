import { ArrowDown, ArrowUp, ArrowUpDown, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLibrary } from '../../app/library-store.ts';
import { Button, Dialog, IconButton, Original } from '../../components/ui.tsx';
import { orderedDocuments } from '../../domain/projects.ts';
import { normalize } from '../../domain/text.ts';
import type { DocumentRecord } from '../../storage/types.ts';
import { KIND_ICON } from '../library/Thumbnail.tsx';

/** A list to choose one document from: another plan, a drawing to link, or a PDF to show for a DWG. */
export function DocumentPicker({ title, documents, currentId, note, orderIn, onPick, onAdd, onClose }: {
  title: string; documents: DocumentRecord[]; currentId?: string; note?: string;
  /** Lets the person change the order of Previous and Next in this project. */
  orderIn?: string | null;
  onPick: (document: DocumentRecord) => void; onAdd?: () => void; onClose: () => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [ordering, setOrdering] = useState(false);
  const { projects, reorder } = useLibrary.getState();
  const wanted = normalize(query);
  const list = wanted ? documents.filter((d) => normalize(`${d.displayName} ${d.fileName}`).includes(wanted)) : documents;
  const move = (id: string, by: number) => {
    const project = projects.find((p) => p.id === orderIn);
    if (!project) return;
    const ids = orderedDocuments(useLibrary.getState().documents, useLibrary.getState().projects.find((p) => p.id === orderIn) ?? project).map((d) => d.id);
    const at = ids.indexOf(id);
    const to = at + by;
    if (at < 0 || to < 0 || to >= ids.length) return;
    [ids[at], ids[to]] = [ids[to], ids[at]];
    void reorder(project.id, ids);
  };

  return (
    <Dialog title={title} onClose={onClose} className="picker">
      {note && <p>{note}</p>}
      {documents.length > 8 && (
        <div className="search-box"><Search aria-hidden size={22} /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('library.search')} aria-label={t('library.search')} dir={query ? 'auto' : undefined} /></div>
      )}
      <ul className="document-list">
        {list.map((d) => {
          const Icon = KIND_ICON[d.kind];
          return (
            <li key={d.id}>
              <button type="button" className="document-row" aria-current={d.id === currentId ? 'true' : undefined} onClick={() => onPick(d)}>
                <Icon aria-hidden size={26} strokeWidth={1.75} />
                <span className="grow"><strong><Original>{d.displayName}</Original></strong><span>{t(`kind.${d.kind}`)}{d.revision ? <>, {t('sheets.revision', { revision: d.revision })}</> : null}</span></span>
                {d.id === currentId && <span className="now">{t('picker.current')}</span>}
              </button>
              {ordering && (
                <span className="order">
                  <IconButton icon={ArrowUp} label={t('picker.up', { name: d.displayName })} onClick={() => move(d.id, -1)} />
                  <IconButton icon={ArrowDown} label={t('picker.down', { name: d.displayName })} onClick={() => move(d.id, 1)} />
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {list.length === 0 && <p className="hint">{t('picker.empty')}</p>}
      <div className="button-row">
        {onAdd && <Button look="primary" icon={Plus} onClick={onAdd}>{t('picker.add')}</Button>}
        {orderIn && documents.length > 1 && !query && <Button icon={ArrowUpDown} aria-pressed={ordering} onClick={() => setOrdering(!ordering)}>{t(ordering ? 'picker.orderDone' : 'picker.order')}</Button>}
      </div>
    </Dialog>
  );
}
