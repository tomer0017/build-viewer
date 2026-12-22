import { FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLibrary } from '../../app/library-store.ts';
import { Button, Original } from '../../components/ui.tsx';
import { newerRevision, type SheetLink } from '../../domain/links.ts';
import type { DocumentRecord } from '../../storage/types.ts';

/**
 * One drawing that goes with a mark. It says whether a person confirmed it or
 * only the file name matched. The answer is asked for beside the open drawing:
 * nobody can tell whether it is the right one before seeing it.
 */
export function SheetRow({ link, open, onOpen }: { link: SheetLink; open: boolean; onOpen: (sheet: DocumentRecord) => void }) {
  const { t } = useTranslation();
  const documents = useLibrary((s) => s.documents);
  const { sheet, state } = link;
  const newer = newerRevision(sheet, documents);
  return (
    <div className={`sheet-row ${state}`} data-testid="sheet-link">
      <div className="sheet-row-text">
        <strong><Original>{sheet.displayName}</Original></strong>
        <span>{sheet.revision ? t('sheets.revision', { revision: sheet.revision }) : t('sheets.noRevision')}</span>
        <span className="state">{t(`sheets.${state}`)}</span>
        {newer && <span className="warning">{t('sheets.newer', { revision: newer.revision })}</span>}
      </div>
      <Button look="primary" icon={FileText} disabled={open} onClick={() => onOpen(sheet)}>{t(open ? 'sheets.isOpen' : 'sheets.open')}</Button>
    </div>
  );
}
