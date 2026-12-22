import type { ModelData } from './model.ts';

/** On site people talk about the assembly: the piece that arrives on the truck. The part is one tap away. */
export type Scope = 'assembly' | 'part';

/** The nearest assembly with a mark of its own, or the outermost one. */
export function assemblyOf(model: ModelData, row: number): number | null {
  if (model.isAssembly(row)) return row;
  let found: number | null = null;
  for (let at = model.parentOf(row), depth = 0; at >= 0 && depth < 8; at = model.parentOf(at), depth++) {
    if (!model.isAssembly(at)) continue;
    found = at;
    if (model.text(at, 'asmMark')) break;
  }
  return found;
}

/** The piece an assembly is built on: the heaviest, or the longest when weights are missing. */
export function mainPartOf(model: ModelData, assembly: number): number | null {
  let best: number | null = null;
  let most = -1;
  for (const row of model.shapesOf(assembly)) {
    if (row === assembly || model.role(row) === 'fastener') continue;
    const box = model.boxOf([row]);
    const size = box ? Math.hypot(box[3] - box[0], box[4] - box[1], box[5] - box[2]) : 0;
    const weight = (model.num(row, 'weight') || 0) + size / 1000;
    if (weight > most) { most = weight; best = row; }
  }
  return best;
}

/** What is highlighted and described, given what was touched and the chosen scope. */
export function targetRow(model: ModelData, picked: number, scope: Scope): number {
  if (scope === 'assembly') return assemblyOf(model, picked) ?? picked;
  return model.isAssembly(picked) ? mainPartOf(model, picked) ?? picked : picked;
}

/** All pieces with the same mark, in walking order. The mark alone never says which one is meant. */
export function twinsOf(model: ModelData, row: number): number[] {
  const mark = model.mark(row);
  if (!mark) return [row];
  const key = model.normal[model.index.text[model.isAssembly(row) ? 'asmMark' : 'partMark'][row]];
  return model.marks[model.isAssembly(row) ? 'assembly' : 'part'].get(key) ?? [row];
}
