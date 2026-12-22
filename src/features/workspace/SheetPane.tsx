import { Box, ChevronLeft, ChevronRight, Download, FileText, Maximize, Plus, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { answerLink } from '../../app/actions.ts';
import { saveOriginal } from '../../app/files.ts';
import { useLibrary } from '../../app/library-store.ts';
import type { SheetMatch } from '../../app/links.ts';
import { reportProblem } from '../../app/report.ts';
import { Button, MarkTag, Original, ToolButton } from '../../components/ui.tsx';
import { errorCode, type ErrorCode } from '../../domain/errors.ts';
import { companionOf, newerRevision } from '../../domain/links.ts';
import { original, readView, saveView } from '../../storage/library.ts';
import type { DocumentRecord, SheetView } from '../../storage/types.ts';
import { closeSheet, openSheet, type Sheet } from '../../viewer2d/pdf.ts';
import { SheetCanvas } from '../../viewer2d/sheet-canvas.ts';

interface Props {
  document: DocumentRecord; visible: boolean; header: ReactNode; matches: SheetMatch[];
  onShowInModel: (modelId: string, mark: string) => void; onChoosePdf: (dwg: DocumentRecord) => void; onAddPdf: (dwg: DocumentRecord) => void;
}

export function SheetPane(props: Props) {
  const { t } = useTranslation();
  const { document, visible, header, matches, onShowInModel } = props;
  const documents = useLibrary((s) => s.documents);
  const { retry } = useLibrary.getState();
  const companion = document.kind === 'dwg' ? companionOf(document, documents) : null;
  const shown = document.kind === 'dwg' ? companion?.sheet ?? null : document;
  const newer = newerRevision(document, documents);
  const severalModels = new Set(matches.map((m) => m.model.id)).size > 1;

  return (
    <section className="pane sheet-pane" aria-label={t('mode.sheet')} hidden={!visible} inert={!visible}>
      {header}
      {(matches.length > 0 || newer || companion) && (
        <div className="sheet-strip">
          {companion && <p className="strip-note">{t(companion.chosen ? 'dwg.showingChosen' : 'dwg.showingSame')} <Original>{companion.sheet.fileName}</Original></p>}
          {newer && <p className="strip-note warning" role="status">{t('sheets.newerOpen', { revision: newer.revision, name: newer.displayName })}</p>}
          {matches.slice(0, 6).map(({ model, link: l }) => (
            <div key={`${model.id}|${l.mark}`} className={`strip-link ${l.state}`} data-testid="strip-link">
              {l.mark !== null && <MarkTag mark={l.mark} />}
              {severalModels && <span className="strip-model"><Original>{model.displayName}</Original></span>}
              {l.mark !== null && <Button icon={Box} onClick={() => onShowInModel(model.id, l.mark!)}>{t('strip.show')}</Button>}
              <span className="strip-ask">
                <span>{t(`strip.${l.state}`)}</span>
                {l.mark !== null && (l.state === 'confirmed'
                  ? <Button onClick={() => void answerLink(document.id, model.id, l.mark!, 'removed')}>{t('sheets.remove')}</Button>
                  : (
                    <>
                      <Button onClick={() => void answerLink(document.id, model.id, l.mark!, 'confirmed')}>{t('sheets.yes')}</Button>
                      <Button onClick={() => void answerLink(document.id, model.id, l.mark!, 'rejected')}>{t('sheets.no')}</Button>
                    </>
                  ))}
              </span>
            </div>
          ))}
        </div>
      )}
      {shown?.status === 'failed'
        ? <div className="stage"><div className="stage-cover" role="alert"><h2>{t('sheet.failed')}</h2><p>{t(`error.${shown.error ?? 'unknown'}`)}</p><Button look="primary" icon={RotateCw} onClick={() => void retry(shown.id)}>{t('common.retry')}</Button></div></div>
        : shown ? <Paper key={shown.id} document={shown} /> : <NoDwgView {...props} />}
    </section>
  );
}

function Paper({ document }: { document: DocumentRecord }) {
  const { t } = useTranslation();
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<SheetCanvas | null>(null);
  const [state, setState] = useState<{ pages: number; view: SheetView } | null>(null);
  const [failure, setFailure] = useState<ErrorCode | null>(null);
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let gone = false;
    let sheet: Sheet | null = null;
    let saving: ReturnType<typeof setTimeout> | undefined;
    const fail = (error: unknown) => { if (gone) return; const code = errorCode(error); reportProblem(code); setFailure(code === 'unknown' ? 'pdf_invalid' : code); };
    void (async () => {
      try {
        const [file, view] = await Promise.all([original(document), readView(document.id)]);
        sheet = await openSheet(file);
        if (gone) { void closeSheet(sheet); return; }
        const own = new SheetCanvas(holder.current!, sheet, view?.type === 'sheet' ? view : null);
        canvas.current = own;
        setState({ pages: sheet.numPages, view: own.state });
        let page = own.state.page;
        own.onBusy = setBusy;
        own.onFailure = fail;
        own.onChange = (next) => {
          // Only the page number is shown in the interface. Movement stays out of React.
          if (next.page !== page) { page = next.page; setState((s) => s && { ...s, view: next }); }
          clearTimeout(saving);
          saving = setTimeout(() => void saveView(document.id, next), 500);
        };
      } catch (error) { fail(error); }
    })();
    return () => {
      gone = true;
      clearTimeout(saving);
      if (canvas.current) void saveView(document.id, canvas.current.state);
      canvas.current?.dispose();
      canvas.current = null;
      if (sheet) void closeSheet(sheet);
    };
    // The record itself changes when the plan is marked as opened; only another file is a reason to start over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [document.id, round]);

  const page = state?.view.page ?? 1;
  const pages = state?.pages ?? 1;
  return (
    <>
      <div className="stage paper">
        <div className="canvas" ref={holder} tabIndex={0} role="group" aria-label={t('sheet.canvas', { name: document.displayName, page, pages })} aria-busy={busy} dir="ltr" data-testid="sheet-canvas" />
        {pages > 1 && (
          <nav className="pages" aria-label={t('sheet.pages')}>
            <Button look="quiet" icon={ChevronLeft} directional disabled={page <= 1} onClick={() => canvas.current?.goTo(page - 1)}>{t('sheet.previousPage')}</Button>
            <span role="status">{t('sheet.page', { page, pages })}</span>
            <Button look="quiet" icon={ChevronRight} directional className="after" disabled={page >= pages} onClick={() => canvas.current?.goTo(page + 1)}>{t('sheet.nextPage')}</Button>
          </nav>
        )}
        {!state && !failure && <div className="stage-cover" role="status"><h2>{t('sheet.opening')}</h2></div>}
        {failure && <div className="stage-cover" role="alert"><h2>{t('sheet.failed')}</h2><p>{t(`error.${failure}`)}</p><Button look="primary" icon={RotateCw} onClick={() => { setFailure(null); setState(null); setRound((n) => n + 1); }}>{t('common.retry')}</Button></div>}
      </div>
      <div className="dock" role="toolbar" aria-label={t('sheet.tools')}>
        <ToolButton icon={ZoomIn} label={t('sheet.closer')} disabled={!state} onClick={() => canvas.current?.zoomBy(1.6)} />
        <ToolButton icon={ZoomOut} label={t('sheet.further')} disabled={!state} onClick={() => canvas.current?.zoomBy(1 / 1.6)} />
        <ToolButton icon={Maximize} label={t('sheet.wholePage')} disabled={!state} onClick={() => canvas.current?.fit()} />
        <ToolButton icon={RotateCw} label={t('sheet.rotate')} disabled={!state} onClick={() => canvas.current?.rotate()} />
      </div>
    </>
  );
}

/** Says plainly what a browser can't do with a DWG, and offers what does work. */
function NoDwgView({ document, onChoosePdf, onAddPdf }: Props) {
  const { t } = useTranslation();
  return (
    <div className="stage">
      <div className="stage-cover dwg">
        <h2>{t('dwg.title')}</h2>
        <p>{t('dwg.text')}</p>
        <Button look="primary" icon={Plus} onClick={() => onAddPdf(document)}>{t('dwg.add')}</Button>
        <Button icon={FileText} onClick={() => onChoosePdf(document)}>{t('dwg.choose')}</Button>
        <Button icon={Download} onClick={() => void saveOriginal(document)}>{t('dwg.save')}</Button>
      </div>
    </div>
  );
}
