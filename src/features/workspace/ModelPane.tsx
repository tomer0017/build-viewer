import { Eye, Layers, RotateCw, Rotate3d, Ruler, Search, Slice, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { filterBy, goToRow, showAll } from '../../app/actions.ts';
import { useLibrary, type Job } from '../../app/library-store.ts';
import { useModelLinks } from '../../app/links.ts';
import { isChanged, selectedRow, useWorkspace, type Panel } from '../../app/workspace-store.ts';
import { Button, Original, Progress, ToolButton } from '../../components/ui.tsx';
import { normalize } from '../../domain/text.ts';
import type { CameraState, DocumentRecord } from '../../storage/types.ts';
import type { Insets } from '../../viewer3d/engine.ts';
import { currentEngine, openModel } from '../../viewer3d/session.ts';
import { InfoCard } from './InfoCard.tsx';
import { MeasureOverlay } from './MeasureOverlay.tsx';
import { PieceTag } from './PieceTag.tsx';
import { LevelsPanel } from './panels/LevelsPanel.tsx';
import { MeasurePanel } from './panels/MeasurePanel.tsx';
import { SearchPanel } from './panels/SearchPanel.tsx';
import { SectionPanel } from './panels/SectionPanel.tsx';
import { ViewPanel } from './panels/ViewPanel.tsx';

const TOOLS: { panel: Panel; icon: typeof Search }[] = [
  { panel: 'search', icon: Search }, { panel: 'levels', icon: Layers }, { panel: 'view', icon: Rotate3d }, { panel: 'section', icon: Slice }, { panel: 'measure', icon: Ruler },
];
const PANELS: Record<Panel, () => ReactNode> = { search: SearchPanel, levels: LevelsPanel, view: ViewPanel, section: SectionPanel, measure: MeasurePanel };

export function ModelPane({ document, visible, header, openSheet, onOpenSheet, onLink }: {
  document: DocumentRecord; visible: boolean; header: ReactNode; openSheet: DocumentRecord | null; onOpenSheet: (sheet: DocumentRecord) => void; onLink: (mark: string) => void;
}) {
  const { t } = useTranslation();
  const pane = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(0);
  const { phase, progress, error, model, panel, look, focus, beside, roomy, picked, touched, arrival, points } = useWorkspace();
  const { openPanel, pick } = useWorkspace.getState();
  const job = useLibrary((s): Job | undefined => s.jobs[document.id]);
  const retry = useLibrary((s) => s.retry);
  const ready = document.status === 'ready';
  const open = phase === 'ready' && model !== null;
  const links = useModelLinks(document.id, model);

  /** What the open panels cover, so that a piece is framed in the part that can be seen. */
  const insets = useCallback((): Insets => {
    const area = holder.current?.getBoundingClientRect();
    const out: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
    if (!area || !pane.current) return out;
    for (const cover of pane.current.querySelectorAll<HTMLElement>('[data-covers]')) {
      const r = cover.getBoundingClientRect();
      if (r.width === 0) continue;
      if (cover.dataset.covers === 'bottom') out.bottom = Math.max(out.bottom, area.bottom - r.top);
      else if (r.left - area.left < area.right - r.right) out.left = Math.max(out.left, r.right - area.left);
      else out.right = Math.max(out.right, area.right - r.left);
    }
    return out;
  }, []);

  useEffect(() => {
    if (!ready || !holder.current) return;
    return openModel(document.id, holder.current, insets, () => setRound((n) => n + 1));
  }, [document.id, ready, round, insets]);

  useEffect(() => { const engine = currentEngine(); if (engine && open) engine.active = visible; }, [visible, open]);

  useEffect(() => {
    const stage = holder.current!;
    const watch = new ResizeObserver(() => {
      const [w, h] = [stage.clientWidth, stage.clientHeight];
      if (w === 0 || h === 0) return;
      const s = useWorkspace.getState();
      const room = { beside: w >= 1160 || (w >= 640 && w >= h * 1.05), roomy: w >= 1160 };
      if (s.beside === room.beside && s.roomy === room.roomy) return;
      // When only one of them fits, the piece itself matters more than the list it came from.
      useWorkspace.setState({ ...room, panel: !room.roomy && s.roomy && s.picked !== null && s.panel !== 'measure' ? null : s.panel });
    });
    watch.observe(stage);
    return () => watch.disconnect();
  }, []);

  // After the panels have taken their place on the page.
  useEffect(() => { if (focus) void currentEngine()?.fitCorners(focus.box, true, focus.tight); }, [focus]);
  useEffect(() => { if (touched) void currentEngine()?.reveal([...touched, ...touched]); }, [touched]);
  // The view became smaller, because of a drawing beside it or a turned tablet: keep the chosen piece in it.
  const sheetId = openSheet?.id;
  const before = useRef<{ before: CameraState; after: CameraState } | null>(null);
  const firstLayout = useRef(true);
  useEffect(() => {
    if (firstLayout.current) { firstLayout.current = false; return; }
    let gone = false;
    // A moment later, when the picture has its new size and the panels their new places.
    const timer = setTimeout(() => void (async () => {
      const engine = currentEngine();
      const s = useWorkspace.getState();
      if (gone || !engine || s.phase !== 'ready' || !s.model) return;
      // Nobody moved the view since it was adjusted: put it back exactly as it was.
      const last = before.current;
      before.current = null;
      if (last && engine.isAt(last.after)) await engine.restoreCamera(last.before);
      const row = selectedRow(s);
      const box = row === null ? null : s.model.boxOf(s.model.shapesOf(row));
      if (gone || !box) return;
      const camera = engine.cameraState;
      if (await engine.reveal(box)) before.current = { before: camera, after: engine.cameraState };
    })(), 60);
    return () => { gone = true; clearTimeout(timer); };
  }, [sheetId, beside, roomy]);

  // Someone pressed "show in model" on a drawing.
  useEffect(() => {
    if (!open || !visible || arrival?.modelId !== document.id) return;
    useWorkspace.setState({ arrival: null });
    const key = normalize(arrival.mark);
    const rows = model.marks.assembly.get(key) ?? model.marks.part.get(key);
    if (rows) goToRow(rows[0]);
  }, [open, visible, arrival, model, document.id]);

  const keys = (event: KeyboardEvent) => {
    const engine = currentEngine();
    if (!engine || event.ctrlKey || event.metaKey || event.altKey) return;
    const act: Record<string, () => void> = {
      ArrowLeft: () => engine.turn(-0.2, 0), ArrowRight: () => engine.turn(0.2, 0), ArrowUp: () => engine.turn(0, -0.15), ArrowDown: () => engine.turn(0, 0.15),
      '+': () => engine.zoomBy(1.3), '=': () => engine.zoomBy(1.3), '-': () => engine.zoomBy(1 / 1.3), Home: () => void engine.fitAll(), Escape: () => pick(null),
    };
    if (act[event.key]) { event.preventDefault(); act[event.key](); }
  };

  const OpenPanel = open && panel ? PANELS[panel] : null;
  const changed = isChanged(look) || look.visibility.quick || picked !== null || points.length > 0;
  const covered = !roomy && panel !== null;

  return (
    <section className={`pane model-pane${beside ? ' wide' : ' narrow'}`} ref={pane} aria-label={t('mode.model')} hidden={!visible} inert={!visible} data-phase={phase}>
      {header}
      <div className="stage">
        <div className="canvas" ref={holder} tabIndex={0} role="application" aria-label={t('model.canvas', { name: document.displayName })} onKeyDown={keys} dir="ltr" />
        {open && <Filters />}
        {open && <PieceTag />}
        {open && <MeasureOverlay />}
        {OpenPanel && <OpenPanel />}
        {open && picked !== null && !covered && <InfoCard modelDocument={document} links={links} openSheet={openSheet} onOpenSheet={onOpenSheet} onLink={onLink} />}

        {!open && (
          <div className="stage-cover" role="status">
            {document.status === 'failed' || phase === 'failed' ? (
              <>
                <h2>{t('model.failed')}</h2>
                <p>{t(`error.${(phase === 'failed' ? error : document.error) ?? 'unknown'}`)}</p>
                <Button look="primary" icon={RotateCw} onClick={() => (phase === 'failed' ? setRound((n) => n + 1) : void retry(document.id))}>{t('common.retry')}</Button>
              </>
            ) : (
              <>
                <h2>{t(ready ? 'model.opening' : 'model.preparing')}</h2>
                {!ready && <p>{t('model.preparingText')}</p>}
                <Progress value={ready ? progress : job?.progress ?? 0} label={t('model.preparing')} />
                {!ready && <p className="hint">{t(`job.${job?.stage ?? 'waiting'}`)}</p>}
              </>
            )}
          </div>
        )}
      </div>

      <div className="dock" role="toolbar" aria-label={t('tools.title')}>
        {TOOLS.map(({ panel: p, icon }) => <ToolButton key={p} icon={icon} label={t(`tools.${p}`)} active={panel === p} disabled={!open} onClick={() => openPanel(panel === p ? null : p)} data-testid={`tool-${p}`} />)}
        <ToolButton icon={Eye} label={t('tools.showAll')} className={changed ? 'show-all needed' : 'show-all'} disabled={!open} onClick={showAll} data-testid="show-all" />
      </div>
    </section>
  );
}

/** Says why parts of the model are missing right now. Touching a line brings those parts back. */
function Filters() {
  const { t } = useTranslation();
  const model = useWorkspace((s) => s.model)!;
  const { visibility: v, sections } = useWorkspace((s) => s.look);
  const setLook = useWorkspace((s) => s.setLook);
  const chips: [key: string, text: ReactNode, remove: () => void][] = [];
  if (v.isolated) chips.push(['isolated', t('filter.isolated'), () => filterBy({ isolated: null })]);
  if (v.level !== null) chips.push(['level', <>{t(v.below ? 'filter.levelBelow' : 'filter.level')} <Original>{model.index.levels[v.level].label}</Original></>, () => filterBy({ level: null })]);
  if (v.axisFirst !== null) chips.push(['axis1', <>{t('filter.axis')} <Original>{v.axisFirst}</Original></>, () => filterBy({ axisFirst: null })]);
  if (v.axisSecond !== null) chips.push(['axis2', <>{t('filter.axis')} <Original>{v.axisSecond}</Original></>, () => filterBy({ axisSecond: null })]);
  if (v.hiddenRoles.length > 0) chips.push(['roles', t('filter.kinds', { count: v.hiddenRoles.length }), () => filterBy({ hiddenRoles: [] })]);
  if (v.hidden.length > 0) chips.push(['hidden', t('filter.hidden'), () => filterBy({ hidden: [] })]);
  if (sections.length > 0) chips.push(['section', t('filter.section'), () => setLook({ sections: [] })]);
  if (v.quick) chips.push(['quick', t('filter.quick'), () => filterBy({ quick: false })]);
  if (chips.length === 0) return null;
  return (
    <ul className="filters" aria-label={t('filter.title')} data-testid="filters">
      {chips.map(([key, text, remove]) => <li key={key}><button type="button" onClick={remove} title={t('filter.remove')}><span>{text}</span><X aria-hidden size={18} /><span className="visually-hidden">{t('filter.remove')}</span></button></li>)}
    </ul>
  );
}
