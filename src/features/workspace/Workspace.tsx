import { ArrowLeft, ArrowRight, Box, ChevronDown, Columns2, FileText, House, Maximize2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { answerLink, goToRow } from '../../app/actions.ts';
import { chooseFiles } from '../../app/files.ts';
import { useLibrary } from '../../app/library-store.ts';
import { modelFor, useModelLinks, useSheetMatches } from '../../app/links.ts';
import { navigate, viewPath, type Mode, type Route } from '../../app/router.ts';
import { selectedRow, useWorkspace } from '../../app/workspace-store.ts';
import { Button, IconButton, Link, Original, Segmented } from '../../components/ui.tsx';
import { sheetsForMark } from '../../domain/links.ts';
import { neighbours, orderedDocuments } from '../../domain/projects.ts';
import { normalize } from '../../domain/text.ts';
import type { DocumentRecord } from '../../storage/types.ts';
import { DocumentPicker } from './DocumentPicker.tsx';
import { ModelPane } from './ModelPane.tsx';
import { SheetPane } from './SheetPane.tsx';
import { Splitter } from './Splitter.tsx';

type Choice = { type: 'document' } | { type: 'sheet' } | { type: 'model' } | { type: 'link'; mark: string } | { type: 'companion'; dwg: DocumentRecord };

/** Side by side when there is room for two columns, one above the other when the screen is tall. */
function useStacked(): boolean {
  const query = '(max-width: 699px), (max-aspect-ratio: 1/1)';
  const [stacked, setStacked] = useState(() => matchMedia(query).matches);
  useEffect(() => { const m = matchMedia(query); const on = () => setStacked(m.matches); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, []);
  return stacked;
}

export function Workspace({ route }: { route: Extract<Route, { page: 'view' }> }) {
  const { t } = useTranslation();
  const documents = useLibrary((s) => s.documents);
  const document = documents.find((d) => d.id === route.id);
  if (!document) {
    return (
      <main className="not-here">
        <h1>{t('view.notHere')}</h1><p>{t('view.notHereText')}</p>
        <Link to="/" className="button primary"><House aria-hidden size={22} /><span>{t('top.library')}</span></Link>
      </main>
    );
  }
  return <OpenDocument document={document} route={route} />;
}

function OpenDocument({ document, route }: { document: DocumentRecord; route: Extract<Route, { page: 'view' }> }) {
  const { t } = useTranslation();
  const { documents, projects } = useLibrary();
  const { update, opened, importFiles } = useLibrary.getState();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [ratio, setRatio] = useState(0.5);
  const stacked = useStacked();

  const isModel = document.kind === 'ifc';
  const other = documents.find((d) => d.id === route.other && (d.kind === 'ifc') !== isModel) ?? null;
  const modelDocument = isModel ? document : other;
  const sheetDocument = isModel ? other : document;
  const mode: Mode = route.mode ?? (isModel ? 'model' : 'sheet');
  const project = projects.find((p) => p.id === document.projectId) ?? null;
  const ordered = useMemo(() => orderedDocuments(documents, project), [documents, project]);
  const { previous, next, position, total } = neighbours(ordered, document.id);
  const inProject = (kind: 'model' | 'sheet') => ordered.filter((d) => (d.kind === 'ifc') === (kind === 'model'));

  // Whatever was opened stays open behind the other half, so going back is instant and nothing is lost.
  const [kept, setKept] = useState<{ model: string | null; sheet: string | null }>({ model: null, sheet: null });
  const showModel = mode !== 'sheet';
  const showSheet = mode !== 'model';
  const keptModel = modelDocument && (showModel || kept.model === modelDocument.id) ? modelDocument.id : null;
  const keptSheet = sheetDocument && (showSheet || kept.sheet === sheetDocument.id) ? sheetDocument.id : null;
  if (kept.model !== keptModel || kept.sheet !== keptSheet) setKept({ model: keptModel, sheet: keptSheet });

  const workspace = useWorkspace();
  const links = useModelLinks(modelDocument?.id ?? null, workspace.modelId === modelDocument?.id ? workspace.model : null);
  const matches = useSheetMatches(sheetDocument, true);

  useEffect(() => opened(document.id), [document.id, opened]);
  useEffect(() => { globalThis.document.title = `${document.displayName} | BuildArtLab`; return () => { globalThis.document.title = t('app.title'); }; }, [document.displayName, t]);

  const show = (options: { mode: Mode; other: string | null }) => navigate(viewPath(document.id, options), { replace: true });

  /** The drawing that belongs beside the model right now: for the selected piece, or for the model as a whole. */
  const sheetFor = (): string | null => {
    const row = selectedRow(workspace);
    const mark = row === null || !workspace.model ? '' : workspace.model.text(row, 'asmMark') || workspace.model.text(row, 'partMark');
    return (mark ? sheetsForMark(links, mark)[0]?.sheet.id : undefined) ?? links.find((l) => l.mark === null)?.sheet.id ?? null;
  };
  const setMode = (wanted: Mode) => {
    const needsOther = wanted === 'split' || (wanted === 'sheet') === isModel;
    show({ mode: wanted, other: other?.id ?? (needsOther ? (isModel ? sheetFor() : modelFor(document, matches)) : null) });
  };
  // On a phone, half a screen is too little for either of them.
  const roomForTwo = innerHeight >= (stacked ? 900 : 560);

  const openSheet = (sheet: DocumentRecord) => {
    const wanted: Mode = roomForTwo ? 'split' : 'sheet';
    if (isModel) show({ mode: wanted, other: sheet.id });
    else navigate(viewPath(sheet.id, { mode: wanted, other: modelDocument?.id ?? null }));
  };
  const showInModel = (modelId: string, mark: string) => {
    const wanted: Mode = mode === 'split' || roomForTwo ? 'split' : 'model';
    const { model, modelId: openId, phase } = useWorkspace.getState();
    if (openId === modelId && phase === 'ready' && model && showModel) {
      const key = normalize(mark);
      const rows = model.marks.assembly.get(key) ?? model.marks.part.get(key);
      if (rows) goToRow(rows[0]);
    } else useWorkspace.setState({ arrival: { modelId, mark } });
    if (isModel) show({ mode: wanted, other: other?.id ?? null }); else show({ mode: wanted, other: modelId });
  };
  const go = (target: DocumentRecord) => {
    const keepModel = target.kind === 'ifc' ? null : modelDocument?.projectId === target.projectId ? modelDocument?.id ?? null : null;
    navigate(viewPath(target.id, { mode: target.kind !== 'ifc' && mode === 'split' && keepModel ? 'split' : null, other: keepModel }));
  };
  const addSheets = async (then: (added: DocumentRecord) => void) => {
    const [added] = (await importFiles(await chooseFiles({ accept: '.pdf,.dwg,application/pdf' }), document.projectId)).filter((d) => d.kind !== 'ifc');
    if (added) then(added);
  };

  const picked = (target: DocumentRecord) => {
    const now = choice;
    setChoice(null);
    if (now?.type === 'document') go(target);
    if (now?.type === 'sheet') show({ mode, other: target.id });
    if (now?.type === 'model') show({ mode, other: target.id });
    if (now?.type === 'companion') void update(now.dwg.id, { companionId: target.id });
    if (now?.type === 'link' && modelDocument) { void answerLink(target.id, modelDocument.id, now.mark, 'confirmed'); openSheet(target); }
  };

  const paneHeader = (d: DocumentRecord, half: Mode) => mode === 'split' && (
    <header className="pane-head">
      {d.kind === 'ifc' ? <Box aria-hidden size={20} /> : <FileText aria-hidden size={20} />}
      <strong className="grow"><Original>{d.displayName}</Original></strong>
      {d.revision && <span>{t('sheets.revision', { revision: d.revision })}</span>}
      <IconButton icon={Maximize2} size={20} label={t(half === 'model' ? 'split.onlyModel' : 'split.onlySheet')} onClick={() => setMode(half)} />
    </header>
  );
  const nothing = (half: 'model' | 'sheet') => (
    <section className="pane"><div className="stage"><div className="stage-cover">
      <h2>{t(half === 'sheet' ? 'split.noSheet' : 'split.noModel')}</h2>
      <p>{t(half === 'sheet' ? 'split.noSheetText' : 'split.noModelText')}</p>
      {inProject(half).length > 0 && <Button look="primary" icon={half === 'sheet' ? FileText : Box} onClick={() => setChoice({ type: half })}>{t(half === 'sheet' ? 'split.chooseSheet' : 'split.chooseModel')}</Button>}
      {half === 'sheet' && <Button onClick={() => void addSheets((d) => show({ mode, other: d.id }))}>{t('split.addSheet')}</Button>}
    </div></div></section>
  );

  return (
    <div className="workspace">
      <header className="topbar">
        <Link to="/" className="button bar home" aria-label={t('top.library')}><House aria-hidden size={24} /><span>{t('top.library')}</span></Link>
        <nav className="documents" aria-label={t('top.documents')}>
          <Button className="bar" icon={ArrowLeft} directional disabled={!previous} title={previous?.displayName} aria-label={t('top.previous')} onClick={() => previous && go(previous)}>{t('top.previousShort')}</Button>
          <h1>
            <button type="button" className="title" onClick={() => setChoice({ type: 'document' })} data-testid="document-title">
              <strong className="title-name"><Original>{document.displayName}</Original></strong>
              <span className="title-meta">
                {document.revision && <span>{t('sheets.revision', { revision: document.revision })}</span>}
                {total > 1 && <span>{t('top.position', { position, total })}</span>}
              </span>
              <span className="visually-hidden">{t('top.choose')}</span>
              <ChevronDown aria-hidden size={22} />
            </button>
          </h1>
          <Button className="bar after" icon={ArrowRight} directional disabled={!next} title={next?.displayName} aria-label={t('top.next')} onClick={() => next && go(next)}>{t('top.nextShort')}</Button>
        </nav>
        <Segmented<Mode>
          label={t('mode.title')} value={mode} onChange={setMode} className="modes"
          options={[{ value: 'model', text: t('mode.model'), icon: Box }, { value: 'split', text: t('mode.split'), icon: Columns2 }, { value: 'sheet', text: t('mode.sheet'), icon: FileText }]}
        />
      </header>

      <main className={`panes ${mode}${stacked ? ' stacked' : ''}`} style={{ '--share': `${ratio * 100}fr`, '--rest': `${(1 - ratio) * 100}fr` } as React.CSSProperties}>
        {modelDocument && keptModel
          ? <ModelPane key={modelDocument.id} document={modelDocument} visible={showModel} header={paneHeader(modelDocument, 'model')} openSheet={showSheet ? sheetDocument : null} onOpenSheet={openSheet} onLink={(mark) => setChoice({ type: 'link', mark })} />
          : showModel && nothing('model')}
        {mode === 'split' && <Splitter ratio={ratio} stacked={stacked} onChange={setRatio} />}
        {sheetDocument && keptSheet
          ? (
            <SheetPane
              key={sheetDocument.id} document={sheetDocument} visible={showSheet} header={paneHeader(sheetDocument, 'sheet')}
              // With a model open, only what the drawing shows of that model.
              matches={modelDocument ? matches.filter((m) => m.model.id === modelDocument.id) : matches} onShowInModel={showInModel}
              onChoosePdf={(dwg) => setChoice({ type: 'companion', dwg })} onAddPdf={(dwg) => void addSheets((d) => { if (d.kind === 'pdf') void update(dwg.id, { companionId: d.id }); })}
            />
          )
          : showSheet && nothing('sheet')}
      </main>

      {choice?.type === 'document' && <DocumentPicker title={t('picker.title')} documents={ordered} currentId={document.id} orderIn={project?.id} onPick={picked} onClose={() => setChoice(null)} />}
      {choice?.type === 'sheet' && <DocumentPicker title={t('split.chooseSheet')} documents={inProject('sheet')} currentId={sheetDocument?.id} onPick={picked} onAdd={() => void addSheets(picked)} onClose={() => setChoice(null)} />}
      {choice?.type === 'model' && <DocumentPicker title={t('split.chooseModel')} documents={inProject('model')} currentId={modelDocument?.id} onPick={picked} onClose={() => setChoice(null)} />}
      {choice?.type === 'link' && <DocumentPicker title={t('sheets.linkTitle', { mark: choice.mark })} note={t('sheets.linkNote')} documents={inProject('sheet')} onPick={picked} onAdd={() => void addSheets(picked)} onClose={() => setChoice(null)} />}
      {choice?.type === 'companion' && <DocumentPicker title={t('dwg.choose')} documents={inProject('sheet').filter((d) => d.kind === 'pdf')} onPick={picked} onAdd={() => void addSheets((d) => { if (d.kind === 'pdf') picked(d); })} onClose={() => setChoice(null)} />}
    </div>
  );
}
