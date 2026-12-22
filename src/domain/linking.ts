import type { ModelData } from './model.ts';

export interface MarkMatch {
  /** The mark as written in the model. */
  mark: string;
  kind: 'assembly' | 'part';
  /** Rows carrying the mark. The same mark can be used many times. */
  rows: number[];
  /**
   * likely: one clear mark in the file name. possible: several, or a bare
   * number that could mean something else. Neither proves the drawing is
   * current or matches the shape: it is only a match by name.
   */
  certainty: 'likely' | 'possible';
}

/** Finds the marks a drawing's file name seems to talk about. */
export function matchFileToMarks(tokens: string[], model: ModelData): MarkMatch[] {
  const found: MarkMatch[] = [];
  for (const token of tokens) {
    const assembly = model.marks.assembly.get(token);
    const rows = assembly ?? model.marks.part.get(token);
    if (!rows) continue;
    const kind = assembly ? 'assembly' : 'part';
    found.push({ mark: model.mark(rows[0]), kind, rows, certainty: /[a-z\u0400-\u04ff\u0590-\u05ff]/i.test(token) && token.length >= 3 ? 'likely' : 'possible' });
  }
  if (found.length > 1) {
    const clear = found.filter((m) => m.certainty === 'likely');
    // Two clear marks in one name ("B12-B15"): a person has to say which.
    if (clear.length !== 1) for (const m of found) m.certainty = 'possible';
    found.sort((a, b) => Number(b.certainty === 'likely') - Number(a.certainty === 'likely'));
  }
  return found;
}
