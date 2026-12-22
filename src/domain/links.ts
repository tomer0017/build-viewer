import type { DocumentRecord, LinkRecord } from '../storage/types.ts';
import { matchFileToMarks } from './linking.ts';
import type { ModelData } from './model.ts';
import { naturalCompare, normalize } from './text.ts';

export interface SheetLink {
  sheet: DocumentRecord;
  /** As written in the model. Null: the drawing belongs to the model as a whole. */
  mark: string | null;
  /** confirmed by a person, or found by file name: likely when one clear mark matches, possible otherwise. */
  state: 'confirmed' | 'likely' | 'possible';
}

/**
 * Which drawings go with which marks of one model. The caller passes only
 * drawings of the model's own project: the same mark in another project is
 * another piece of steel.
 */
export function linkSheets(model: ModelData, modelId: string, sheets: DocumentRecord[], links: LinkRecord[], sameProject: boolean): SheetLink[] {
  const out: SheetLink[] = [];
  for (const sheet of sheets) {
    const own = links.filter((l) => l.sheetId === sheet.id && l.modelId === modelId);
    const confirmed = own.filter((l) => l.state === 'confirmed');
    for (const link of confirmed) out.push({ sheet, mark: link.mark, state: 'confirmed' });
    // A person's answer replaces guesses by name.
    if (confirmed.some((l) => l.mark !== null)) continue;
    const rejected = new Set(own.filter((l) => l.state === 'rejected').map((l) => normalize(l.mark ?? '')));
    for (const match of matchFileToMarks(sheet.tokens, model)) {
      if (!rejected.has(normalize(match.mark))) out.push({ sheet, mark: match.mark, state: sameProject ? match.certainty : 'possible' });
    }
  }
  return out;
}

const RANK = { confirmed: 0, likely: 1, possible: 2 } as const;

/** Drawings for one mark: confirmed first, then the newest revision, and a PDF before a DWG that can't be shown. */
export function sheetsForMark(links: SheetLink[], mark: string): SheetLink[] {
  const key = normalize(mark);
  if (!key) return [];
  return links
    .filter((l) => l.mark !== null && normalize(l.mark) === key)
    .sort((a, b) => RANK[a.state] - RANK[b.state]
      || Number(b.sheet.kind === 'pdf') - Number(a.sheet.kind === 'pdf')
      || naturalCompare(b.sheet.revision ?? '', a.sheet.revision ?? ''));
}

/** Another drawing with the same name and a later revision: the one on screen may be out of date. */
export function newerRevision(sheet: DocumentRecord, sheets: DocumentRecord[]): DocumentRecord | null {
  if (!sheet.revision) return null;
  const nameOf = (d: DocumentRecord) => d.tokens.filter((t) => t !== normalize(d.revision ?? '')).join('|');
  const name = nameOf(sheet);
  if (!name) return null;
  return sheets
    .filter((d) => d.id !== sheet.id && d.projectId === sheet.projectId && d.kind === sheet.kind && d.revision && nameOf(d) === name && naturalCompare(d.revision, sheet.revision!) > 0)
    .sort((a, b) => naturalCompare(b.revision!, a.revision!))[0] ?? null;
}

/** The PDF to show in place of a DWG: the one a person chose, or the one with the same file name. */
export function companionOf(dwg: DocumentRecord, documents: DocumentRecord[]): { sheet: DocumentRecord; chosen: boolean } | null {
  const pdfs = documents.filter((d) => d.kind === 'pdf');
  const chosen = pdfs.find((d) => d.id === dwg.companionId);
  if (chosen) return { sheet: chosen, chosen: true };
  const base = (name: string) => normalize(name.replace(/\.[^.]+$/, ''));
  const same = pdfs.find((d) => d.projectId === dwg.projectId && base(d.fileName) === base(dwg.fileName));
  return same ? { sheet: same, chosen: false } : null;
}
