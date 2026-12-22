import type { ModelData } from './model.ts';
import type { TextColumn } from './model-index.ts';
import { naturalCompare, normalize, queryWords } from './text.ts';

export interface SearchGroup {
  /** Rows with the same mark (or, without marks, the same name and profile), nearest first by grid position. */
  rows: number[];
  mark: string;
  kind: 'assembly' | 'part';
  score: number;
}

export interface SearchResult { groups: SearchGroup[]; total: number }

const FIELD_WEIGHT: [TextColumn, number][] = [
  ['asmMark', 100], ['partMark', 98], ['tag', 90], ['name', 55], ['profile', 60], ['position', 50], ['grade', 32], ['material', 30], ['ifcClass', 18],
];
const EXTRA_WEIGHT = 35;

/** 0 no match, then: inside, starts with, same number, same text. */
const QUALITY = [0, 0.45, 0.65, 0.85, 1];

function qualityOf(text: string, query: string, digits: boolean): number {
  if (!text) return 0;
  const at = text.indexOf(query);
  if (at < 0) return 0;
  if (text.length === query.length) return 4;
  // People on site say "305" for K305. That beats 3050 and 1305.
  if (digits && at > 0 && at + query.length === text.length && !/\d/.test(text[at - 1])) return 3;
  return at === 0 ? 2 : 1;
}

const LOOKS_LIKE_GUID = /^[0-3][0-9A-Za-z_$]{7,21}$/;

export function searchModel(model: ModelData, query: string, maxGroups = 120): SearchResult {
  const whole = normalize(query);
  if (!whole) return { groups: [], total: 0 };
  const { index, normal } = model;

  const rate = (needle: string) => {
    const digits = /^\d+$/.test(needle);
    const out = new Uint8Array(normal.length);
    for (let i = 1; i < normal.length; i++) out[i] = qualityOf(normal[i], needle, digits);
    return out;
  };
  const wholeQuality = rate(whole);
  const words = queryWords(query);
  const wordQualities = words.length > 1 ? words.map(rate) : [];
  const short = whole.length < 2;
  const guid = query.trim();
  const byGuid = LOOKS_LIKE_GUID.test(guid);

  const best = (row: number, quality: Uint8Array): number => {
    const parent = index.parent[row];
    let score = 0;
    for (const [column, weight] of FIELD_WEIGHT) {
      // A part inherits these from its assembly, which is already a result of its own.
      if (parent >= 0 && (column === 'asmMark' || column === 'position')) continue;
      const q = quality[index.text[column][row]];
      if (q === 0 || (short && (q < 2 || weight < 90))) continue;
      score = Math.max(score, QUALITY[q] * weight);
    }
    if (!short) for (let i = index.extraStart[row]; i < index.extraStart[row + 1]; i++) score = Math.max(score, QUALITY[quality[index.extra[i]]] * EXTRA_WEIGHT);
    return score;
  };

  const scores = new Float32Array(model.count);
  for (let row = 0; row < model.count; row++) {
    let score = best(row, wholeQuality);
    if (score === 0 && wordQualities.length > 0) {
      let sum = 0;
      for (const quality of wordQualities) {
        // Position belongs to the assembly, but "HEA200 D-C" should still find the part.
        const s = best(row, quality) || QUALITY[quality[index.text.position[row]]] * 40;
        if (s === 0) { sum = 0; break; }
        sum += s;
      }
      score = (sum / wordQualities.length) * 0.8;
    }
    // On a tie, the piece you can walk up to comes before the bolts that hold it.
    if (model.role(row) === 'fastener') score *= 0.7;
    else if (score > 0 && model.isAssembly(row)) score += 0.5;
    if (byGuid && index.guids[row].startsWith(guid)) score = Math.max(score, index.guids[row] === guid ? 100 : 70);
    scores[row] = score;
  }

  const groups = new Map<string, SearchGroup>();
  let total = 0;
  for (let row = 0; row < model.count; row++) {
    const score = scores[row];
    if (score === 0) continue;
    const parent = index.parent[row];
    // The assembly already answers for its main part when both match equally well.
    if (parent >= 0 && scores[parent] >= score) continue;
    total++;
    const kind = model.isAssembly(row) ? 'assembly' : 'part';
    const mark = model.mark(row);
    const key = `${kind}|${mark || `${index.text.name[row]}/${index.text.profile[row]}`}`;
    const group = groups.get(key);
    if (group) { group.rows.push(row); group.score = Math.max(group.score, score); }
    else groups.set(key, { rows: [row], mark, kind, score });
  }

  const ranked = [...groups.values()]
    .sort((a, b) => b.score - a.score || naturalCompare(a.mark, b.mark) || a.rows[0] - b.rows[0])
    .slice(0, maxGroups);
  for (const group of ranked) sortByPlace(model, group.rows);
  return { groups: ranked, total };
}

/** Pieces with the same mark are told apart by where they are, so that is their order. */
export function sortByPlace(model: ModelData, rows: number[]): void {
  const { index } = model;
  rows.sort((a, b) =>
    naturalCompare(model.text(a, 'position'), model.text(b, 'position'))
    || (index.box[a * 6 + 4] || 0) - (index.box[b * 6 + 4] || 0)
    || index.id[a] - index.id[b]);
}
