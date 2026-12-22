import { FLAG, ROLES, type NumberColumn, type Role, type StoredIndex, type TextColumn } from './model-index.ts';
import { parsePosition } from './position.ts';
import { naturalCompare, normalize } from './text.ts';

export interface AxisSet { first: string[]; second: string[] }

/** A stored index with the lookups the interface needs. Rows, not ids, everywhere inside. */
export class ModelData {
  readonly index: StoredIndex;
  /** Every string of the model, normalised once. */
  readonly normal: string[];
  private readonly rows = new Map<number, number>();
  private readonly kids = new Map<number, number[]>();
  private axisCache: { sets: AxisSet; first: Map<string, Set<number>>; second: Map<string, Set<number>> } | null = null;
  private markCache: { assembly: Map<string, number[]>; part: Map<string, number[]> } | null = null;

  constructor(index: StoredIndex) {
    this.index = index;
    this.normal = index.strings.map(normalize);
    for (let row = 0; row < index.count; row++) {
      this.rows.set(index.id[row], row);
      const p = index.parent[row];
      if (p >= 0) {
        const list = this.kids.get(p);
        if (list) list.push(row); else this.kids.set(p, [row]);
      }
    }
  }

  get count(): number { return this.index.count; }
  text(row: number, column: TextColumn): string { return this.index.strings[this.index.text[column][row]]; }
  num(row: number, column: NumberColumn): number { return this.index.num[column][row]; }
  role(row: number): Role { return ROLES[this.index.role[row]]; }
  has(row: number, flag: keyof typeof FLAG): boolean { return (this.index.flags[row] & FLAG[flag]) !== 0; }
  rowOf(id: number): number | undefined { return this.rows.get(id); }
  parentOf(row: number): number { return this.index.parent[row]; }
  isAssembly(row: number): boolean { return this.role(row) === 'assembly'; }

  /** Everything with a shape inside an assembly, however deep. A plain part is just itself. */
  shapesOf(row: number): number[] {
    const out: number[] = [];
    const visit = (r: number, depth: number) => {
      if (this.has(r, 'geometry')) out.push(r);
      if (depth < 8) for (const kid of this.kids.get(r) ?? []) visit(kid, depth + 1);
    };
    visit(row, 0);
    return out;
  }
  partsOf(row: number): number[] { return this.kids.get(row) ?? []; }
  ids(rows: Iterable<number>): number[] { return Array.from(rows, (r) => this.index.id[r]); }

  /** minX, minY, minZ, maxX, maxY, maxZ, or null without a shape. */
  boxOf(rows: Iterable<number>): number[] | null {
    const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const { box } = this.index;
    for (const row of rows) {
      if (Number.isNaN(box[row * 6])) continue;
      for (let i = 0; i < 6; i++) out[i] = i < 3 ? Math.min(out[i], box[row * 6 + i]) : Math.max(out[i], box[row * 6 + i]);
    }
    return Number.isFinite(out[0]) ? out : null;
  }

  /** The number people look for first: the assembly's mark, or the part's own. */
  mark(row: number): string {
    return this.isAssembly(row) ? this.text(row, 'asmMark') : this.text(row, 'partMark');
  }

  private buildAxes() {
    if (this.axisCache) return this.axisCache;
    const first = new Map<string, Set<number>>();
    const second = new Map<string, Set<number>>();
    const add = (map: Map<string, Set<number>>, axis: string, row: number) => {
      const set = map.get(axis);
      if (set) set.add(row); else map.set(axis, new Set([row]));
    };
    const parsed = new Map<number, ReturnType<typeof parsePosition>>();
    for (let row = 0; row < this.count; row++) {
      const at = this.index.text.position[row];
      if (!at) continue;
      let position = parsed.get(at);
      if (position === undefined) { position = parsePosition(this.index.strings[at]); parsed.set(at, position); }
      if (!position) continue;
      for (const a of position.first) add(first, a, row);
      for (const a of position.second) add(second, a, row);
    }
    const names = (map: Map<string, Set<number>>) => [...map.keys()].sort(naturalCompare);
    this.axisCache = { sets: { first: names(first), second: names(second) }, first, second };
    return this.axisCache;
  }
  get axes(): AxisSet { return this.buildAxes().sets; }
  onAxis(group: keyof AxisSet, axis: string): ReadonlySet<number> { return this.buildAxes()[group].get(axis) ?? new Set(); }

  /** Rows by normalised mark, for matching drawings to steel. */
  get marks() {
    if (this.markCache) return this.markCache;
    const assembly = new Map<string, number[]>();
    const part = new Map<string, number[]>();
    for (let row = 0; row < this.count; row++) {
      const isAssembly = this.isAssembly(row);
      const at = this.index.text[isAssembly ? 'asmMark' : 'partMark'][row];
      if (!at) continue;
      const map = isAssembly ? assembly : part;
      const key = this.normal[at];
      const list = map.get(key);
      if (list) list.push(row); else map.set(key, [row]);
    }
    this.markCache = { assembly, part };
    return this.markCache;
  }

  roleCounts(): Map<Role, number> {
    const counts = new Map<Role, number>();
    for (let row = 0; row < this.count; row++) {
      if (!this.has(row, 'geometry')) continue;
      const role = this.role(row);
      counts.set(role, (counts.get(role) ?? 0) + 1);
    }
    return counts;
  }
}
