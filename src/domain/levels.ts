import { meaningful } from './text.ts';
import type { Level } from './model-index.ts';
import { formatElevation, parseElevation } from './units.ts';

export interface LevelInput {
  /** Metres from a height in 3D space to the elevation written in the model. */
  offset: number;
  storeys: { name: string | null; elevation: number; elements: number }[];
  grids: { name: string; y: number }[];
  /** Horizontal members: height of the top face, and horizontal length as weight. */
  pieces: { top: number; weight: number }[];
}

const SAME_LEVEL = 0.12;
const APART = 0.9;
const MAX_LEVELS = 16;

/**
 * Drawings often name levels by site height ("+120.500") while the model counts
 * from its own zero ("+8.500"). When the named grids agree on the difference,
 * every level can be shown the way the drawings show it.
 */
export function siteDatum(grids: LevelInput['grids']): number | null {
  const differences = grids
    .map((g) => ({ g, written: parseElevation(g.name) }))
    .filter((x) => x.written !== null)
    .map((x) => x.written! - x.g.y)
    .sort((a, b) => a - b);
  if (differences.length < 2) return null;
  const middle = differences[differences.length >> 1];
  const agreeing = differences.filter((d) => Math.abs(d - middle) < 0.02).length;
  return agreeing >= differences.length * 0.7 ? middle : null;
}

/**
 * Real steel models rarely have usable storeys: both reference models carry a
 * single one called "Undefined". So levels come from, in order: named storeys,
 * the heights where the horizontal steel actually is, and grids to name them.
 */
export function computeLevels(input: LevelInput): Level[] {
  const { offset } = input;
  const named = input.storeys.filter((s) => meaningful(s.name) && Number.isFinite(s.elevation));
  if (named.length >= 2) {
    // The converter writes storey elevations as absolute heights in metres.
    return named
      .map((s): Level => ({ elevation: s.elevation, y: s.elevation - offset, label: s.name!, source: 'storey' }))
      .sort((a, b) => a.elevation - b.elevation);
  }

  const total = input.pieces.reduce((sum, p) => sum + p.weight, 0);
  if (total === 0) return [];
  const sorted = [...input.pieces].sort((a, b) => a.top - b.top);
  const clusters: { y: number; weight: number }[] = [];
  let start = 0;
  for (let i = 1; i <= sorted.length; i++) {
    if (i < sorted.length && sorted[i].top - sorted[i - 1].top <= 0.02 && sorted[i].top - sorted[start].top <= SAME_LEVEL) continue;
    const group = sorted.slice(start, i);
    const weight = group.reduce((sum, p) => sum + p.weight, 0);
    // The height most of the steel agrees on, not an average nobody drew.
    const byHeight = new Map<number, number>();
    for (const p of group) { const mm = Math.round(p.top * 1000); byHeight.set(mm, (byHeight.get(mm) ?? 0) + p.weight); }
    const y = [...byHeight].sort((a, b) => b[1] - a[1])[0][0] / 1000;
    clusters.push({ y, weight });
    start = i;
  }

  const chosen: typeof clusters = [];
  for (const c of [...clusters].sort((a, b) => b.weight - a.weight)) {
    if (chosen.length >= MAX_LEVELS || c.weight < Math.max(total * 0.004, 3)) break;
    if (chosen.every((k) => Math.abs(k.y - c.y) >= APART)) chosen.push(c);
  }

  const datum = siteDatum(input.grids);
  return chosen
    .sort((a, b) => a.y - b.y)
    .map(({ y }): Level => {
      const elevation = Math.round((y + offset) * 1000) / 1000;
      const near = input.grids
        .filter((g) => Math.abs(g.y - y) <= 0.16 && meaningful(g.name))
        .sort((g, h) => Math.abs(g.y - y) - Math.abs(h.y - y))[0];
      if (near) return { elevation, y, label: near.name, source: 'grid' };
      return { elevation, y, label: formatElevation(datum === null ? elevation : y + datum), source: 'steel' };
    });
}
