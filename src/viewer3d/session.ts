import { useLibrary } from '../app/library-store.ts';
import { reportProblem } from '../app/report.ts';
import { useToast } from '../app/toast-store.ts';
import { PLAIN_LOOK, selectedRow, useWorkspace, type Look } from '../app/workspace-store.ts';
import { errorCode } from '../domain/errors.ts';
import { ModelData } from '../domain/model.ts';
import { ROLES } from '../domain/model-index.ts';
import { SHOW_ALL, visibleRows } from '../domain/visibility.ts';
import { i18next } from '../i18n/index.ts';
import * as library from '../storage/library.ts';
import type { ModelView } from '../storage/types.ts';
import type { Insets, ModelEngine } from './engine.ts';

let engine: ModelEngine | null = null;
/** The open 3D view, for buttons that act on the camera. */
export const currentEngine = (): ModelEngine | null => engine;

/** A stored view may come from an older version of the app or of the file. Keep only what still makes sense. */
function readableView(view: ModelView | null, model: ModelData): { look: Look; picked: number | null } | null {
  if (view?.type !== 'model') return null;
  const v = { ...SHOW_ALL, ...view.visibility };
  const exists = (id: number) => model.rowOf(id) !== undefined;
  const isolated = v.isolated?.filter(exists) ?? null;
  return {
    look: {
      ghost: view.ghost && view.selected !== null,
      sections: view.sections.filter((s) => ['x', 'y', 'z'].includes(s.axis) && Number.isFinite(s.at)),
      visibility: {
        ...v,
        hidden: v.hidden.filter(exists),
        isolated: isolated?.length ? isolated : null,
        level: v.level !== null && model.index.levels[v.level] ? v.level : null,
        hiddenRoles: v.hiddenRoles.filter((r) => ROLES.includes(r)),
        axisFirst: v.axisFirst !== null && model.axes.first.includes(v.axisFirst) ? v.axisFirst : null,
        axisSecond: v.axisSecond !== null && model.axes.second.includes(v.axisSecond) ? v.axisSecond : null,
      },
    },
    picked: view.selected === null ? null : model.rowOf(view.selected) ?? null,
  };
}

/**
 * Opens a prepared model in a container and keeps the picture in step with the
 * workspace state. Returns the function that closes it and frees its memory.
 */
export function openModel(documentId: string, container: HTMLElement, insets: () => Insets, onLost: () => void): () => void {
  const store = useWorkspace;
  let closed = false;
  let own: ModelEngine | null = null;
  const stops: (() => void)[] = [];
  store.getState().begin(documentId);

  const save = () => {
    const s = store.getState();
    if (!own || s.modelId !== documentId || !s.model) return;
    void library.saveView(documentId, {
      type: 'model', camera: own.cameraState, visibility: s.look.visibility, ghost: s.look.ghost, sections: s.look.sections,
      selected: s.picked === null ? null : s.model.index.id[s.picked],
    });
  };
  let saving: ReturnType<typeof setTimeout> | undefined;
  const saveSoon = () => { clearTimeout(saving); saving = setTimeout(save, 600); };

  void (async () => {
    try {
      const [stored, view, module] = await Promise.all([library.readModel(documentId), library.readView(documentId), import('./engine.ts')]);
      if (closed) return;
      if (!stored) {
        // Cleared by the browser, or made by an older version: prepare it again from the original file.
        await useLibrary.getState().retry(documentId);
        return;
      }
      const model = new ModelData(stored.index);
      own = engine = new module.ModelEngine(container);
      own.insets = insets;
      await own.load(stored.fragments, documentId, (progress) => { if (!closed) store.setState({ progress }); });
      if (closed) return;

      const restored = readableView(view as ModelView | null, model);
      const camera = (view as ModelView | null)?.type === 'model' ? (view as ModelView).camera : null;
      own.box = model.boxOf(model.index.parent.keys());
      if (camera) await own.restoreCamera(camera); else await own.setView('3d', null, false);
      if (closed) return;

      own.onTap = (x, y, touch) => void (async () => {
        const s = store.getState();
        if (s.panel === 'measure') {
          const hit = await own!.pickPoint(x, y, touch);
          if (closed) return;
          if (hit) s.addPoint(hit.point.toArray() as [number, number, number]);
          else useToast.getState().show(i18next.t('measure.missed'));
          return;
        }
        const hit = await own!.pick(x, y, touch);
        if (closed) return;
        s.pick(hit ? model.rowOf(hit.id) ?? null : null, hit?.point.toArray());
      })();
      own.onRest = saveSoon;
      own.onContextLost = () => { save(); onLost(); };

      const apply = follow(own, model);
      stops.push(store.subscribe((s) => { if (s.modelId === documentId && s.model) { apply(s.look, selectedRow(s)); saveSoon(); } }));
      const leaving = () => { if (document.visibilityState === 'hidden') save(); };
      document.addEventListener('visibilitychange', leaving);
      window.addEventListener('pagehide', save);
      stops.push(() => { document.removeEventListener('visibilitychange', leaving); window.removeEventListener('pagehide', save); });

      store.getState().opened(model, restored ?? { look: PLAIN_LOOK, picked: null });
    } catch (error) {
      if (closed) return;
      const code = errorCode(error);
      reportProblem(code);
      store.setState({ phase: 'failed', error: code });
    }
  })();

  return () => {
    closed = true;
    clearTimeout(saving);
    save();
    for (const stop of stops) stop();
    if (engine === own) engine = null;
    void own?.dispose();
    store.getState().end(documentId);
  };
}

/** Sends the engine only what changed since the last call, in order, never two changes at once. */
function follow(engine: ModelEngine, model: ModelData): (look: Look, selected: number | null) => void {
  let shown: { look: Look; selected: number | null } = { look: PLAIN_LOOK, selected: null };
  let wanted = shown;
  let busy = false;
  const idOf = (row: number) => model.index.id[row];

  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      while (wanted !== shown) {
        const [from, to] = [shown, wanted];
        shown = to;
        if (from.look.sections !== to.look.sections) engine.setSections(to.look.sections);
        if (from.look.visibility !== to.look.visibility) await engine.setVisible(visibleRows(model, to.look.visibility), idOf);
        const ids = to.selected === null ? [] : model.ids(model.shapesOf(to.selected));
        if (from.selected !== to.selected) await engine.select(ids);
        if (from.look.ghost !== to.look.ghost || (to.look.ghost && from.selected !== to.selected)) await engine.ghostAllBut(to.look.ghost && ids.length > 0 ? ids : null);
      }
    } finally { busy = false; }
  };
  return (look, selected) => {
    if (look === wanted.look && selected === wanted.selected) return;
    wanted = { look, selected };
    void run();
  };
}
