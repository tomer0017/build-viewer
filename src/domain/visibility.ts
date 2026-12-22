import type { ModelData } from './model.ts';
import { ROLES, type Role } from './model-index.ts';

/** What the person asked to see. Everything here can be undone with "Show all". */
export interface VisibilityState {
  /** Ids hidden one by one. */
  hidden: number[];
  /** When set, only these ids are shown. */
  isolated: number[] | null;
  /** Position in the model's list of levels. */
  level: number | null;
  /** With a level: also show everything under it. */
  below: boolean;
  /** Kinds left out. */
  hiddenRoles: Role[];
  /** Grid axes to stay near. */
  axisFirst: string | null;
  axisSecond: string | null;
  /** Quick View: leave out small bolts, nuts and washers. */
  quick: boolean;
}

export const SHOW_ALL: VisibilityState = {
  hidden: [], isolated: null, level: null, below: false, hiddenRoles: [], axisFirst: null, axisSecond: null, quick: false,
};

/** True when something the person did leaves parts out. Quick View is announced on its own. */
export function isFiltered(v: VisibilityState): boolean {
  return v.hidden.length > 0 || v.isolated !== null || v.level !== null || v.hiddenRoles.length > 0 || v.axisFirst !== null || v.axisSecond !== null;
}

/** Heights that belong to a level: the steel carrying the floor, and the railing standing on it. */
export function levelRange(model: ModelData, level: number): { from: number; to: number } | null {
  const { levels } = model.index;
  const at = levels[level];
  if (!at) return null;
  const under = levels[level - 1];
  const over = levels[level + 1];
  return {
    from: Math.max(at.y - 0.9, under ? under.y + 0.05 : -Infinity),
    to: Math.min(at.y + 1.25, over ? over.y - 0.35 : Infinity),
  };
}

/** One byte per row: 1 when the row's shape should be drawn. */
export function visibleRows(model: ModelData, v: VisibilityState): Uint8Array {
  const { index } = model;
  const out = new Uint8Array(model.count);
  const hidden = new Set(v.hidden);
  const isolated = v.isolated ? new Set(v.isolated) : null;
  const range = v.level === null ? null : levelRange(model, v.level);
  const hiddenRoles = new Set(v.hiddenRoles.map((r) => ROLES.indexOf(r)));
  const first = v.axisFirst === null ? null : model.onAxis('first', v.axisFirst);
  const second = v.axisSecond === null ? null : model.onAxis('second', v.axisSecond);

  for (let row = 0; row < model.count; row++) {
    if (!model.has(row, 'geometry')) continue;
    const id = index.id[row];
    if (hidden.has(id)) continue;
    if (isolated) {
      // An isolated piece is shown complete, with its bolts.
      if (isolated.has(id)) out[row] = 1;
      continue;
    }
    if (v.quick && model.has(row, 'small')) continue;
    if (hiddenRoles.has(index.role[row])) continue;
    if (range) {
      const bottom = index.box[row * 6 + 1];
      const top = index.box[row * 6 + 4];
      if (bottom > range.to || (!v.below && top < range.from)) continue;
    }
    if ((first && !first.has(row)) || (second && !second.has(row))) continue;
    out[row] = 1;
  }
  return out;
}
