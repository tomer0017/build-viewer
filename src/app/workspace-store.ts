import { create } from 'zustand';
import type { ErrorCode } from '../domain/errors.ts';
import type { ModelData } from '../domain/model.ts';
import { targetRow, type Scope } from '../domain/selection.ts';
import { isFiltered, SHOW_ALL, visibleRows, type VisibilityState } from '../domain/visibility.ts';
import type { SectionState } from '../storage/types.ts';

export type Panel = 'search' | 'levels' | 'view' | 'section' | 'measure';
export type Point = [number, number, number];

/** How the model is shown. Kept as plain data, so any step can be taken back. */
export interface Look { visibility: VisibilityState; ghost: boolean; sections: SectionState[] }
export const PLAIN_LOOK: Look = { visibility: SHOW_ALL, ghost: false, sections: [] };

interface WorkspaceState {
  modelId: string | null;
  model: ModelData | null;
  phase: 'none' | 'opening' | 'ready' | 'failed';
  progress: number;
  error: ErrorCode | null;

  /** Row that was touched or found. What is highlighted also depends on the scope. */
  picked: number | null;
  scope: Scope;
  look: Look;
  panel: Panel | null;
  query: string;
  points: Point[];
  /** Asks the 3D view to frame a box, once the panels are where they will be. */
  focus: { box: number[]; count: number; tight?: boolean } | null;
  /** Panels stand beside the model. Otherwise they cover its lower part. */
  beside: boolean;
  /** There is room for a panel and the information card together. */
  roomy: boolean;
  /** Where the picked piece was touched. Null when it was chosen from a list. */
  touched: Point | null;
  /** A mark to look for as soon as this model is open. */
  arrival: { modelId: string; mark: string } | null;

  begin(modelId: string): void;
  opened(model: ModelData, view: { look: Look; picked: number | null } | null): void;
  end(modelId: string): void;
  pick(row: number | null, at?: Point): void;
  /** Goes to a piece from a list: selected, framed, and visible even when it was filtered out. */
  goTo(row: number): { broughtBack: boolean };
  setScope(scope: Scope): void;
  /** Frames one piece without changing anything else. */
  setFocus(row: number): void;
  /** Frames everything that is not filtered out. */
  focusVisible(): void;
  setLook(change: Partial<Look>): void;
  setVisibility(change: Partial<VisibilityState>): void;
  openPanel(panel: Panel | null): void;
  addPoint(point: Point): void;
  clearPoints(): void;
}

const fresh = {
  model: null, phase: 'none' as const, progress: 0, error: null, picked: null, touched: null, look: PLAIN_LOOK, panel: null, query: '', points: [], focus: null,
};
let focusCount = 0;

export const useWorkspace = create<WorkspaceState>((set, get) => ({
  modelId: null, ...fresh, scope: 'assembly', beside: true, roomy: true, arrival: null,

  begin(modelId) { set({ ...fresh, modelId, phase: 'opening' }); },
  opened(model, view) { set({ model, phase: 'ready', progress: 1, look: view?.look ?? PLAIN_LOOK, picked: view?.picked ?? null }); },
  end(modelId) { if (get().modelId === modelId) set({ modelId: null, ...fresh }); },

  pick(row, at) {
    set((s) => ({ picked: row, touched: row === null ? null : at ?? null, look: row === null && s.look.ghost ? { ...s.look, ghost: false } : s.look }));
  },

  goTo(row) {
    const { model, look } = get();
    if (!model) return { broughtBack: false };
    const shapes = model.shapesOf(row);
    const shown = visibleRows(model, look.visibility);
    const missing = !shapes.some((r) => shown[r] === 1);
    const box = model.boxOf(shapes);
    set({
      picked: row,
      touched: null,
      scope: model.isAssembly(row) ? 'assembly' : 'part',
      // Seen through everything in front of it: "where is it" is the question being asked.
      look: { ...look, ghost: true, visibility: missing ? { ...SHOW_ALL, quick: look.visibility.quick && !shapes.every((r) => model.has(r, 'small')) } : look.visibility },
      focus: box ? { box, count: ++focusCount } : null,
    });
    return { broughtBack: missing && isFiltered(look.visibility) };
  },

  setScope(scope) { set({ scope }); },
  setFocus(row) {
    const { model } = get();
    const box = model?.boxOf(model.shapesOf(row));
    if (box) set({ focus: { box, count: ++focusCount } });
  },
  focusVisible() {
    const { model, look } = get();
    if (!model) return;
    const shown = visibleRows(model, look.visibility);
    const box = model.boxOf([...shown.keys()].filter((row) => shown[row] === 1));
    if (box) set({ focus: { box, count: ++focusCount, tight: true } });
  },
  setLook(change) { set((s) => ({ look: { ...s.look, ...change } })); },
  setVisibility(change) { set((s) => ({ look: { ...s.look, visibility: { ...s.look.visibility, ...change } } })); },
  openPanel(panel) { set((s) => ({ panel, points: panel === 'measure' ? s.points : [] })); },
  addPoint(point) { set((s) => ({ points: s.points.length >= 2 ? [point] : [...s.points, point] })); },
  clearPoints() { set({ points: [] }); },
}));

/** The row that is highlighted and described, or null. */
export function selectedRow(s: Pick<WorkspaceState, 'model' | 'picked' | 'scope'>): number | null {
  return s.model && s.picked !== null ? targetRow(s.model, s.picked, s.scope) : null;
}

/** True while anything is hidden, cut or see-through: that is when "Show all" has work to do. */
export function isChanged(look: Look): boolean {
  return isFiltered(look.visibility) || look.ghost || look.sections.length > 0;
}
