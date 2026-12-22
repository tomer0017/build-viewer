import type { DocumentRecord, ProjectRecord } from '../storage/types.ts';
import { naturalCompare } from './text.ts';

/** The person's own order first, then the rest: models before drawings, by name. */
export function orderedDocuments(documents: DocumentRecord[], project: ProjectRecord | null): DocumentRecord[] {
  const place = new Map((project?.order ?? []).map((id, i) => [id, i]));
  return documents
    .filter((d) => d.projectId === (project?.id ?? null))
    .sort((a, b) =>
      (place.get(a.id) ?? Infinity) - (place.get(b.id) ?? Infinity) || 0
      || Number(b.kind === 'ifc') - Number(a.kind === 'ifc')
      || naturalCompare(a.displayName, b.displayName)
      || a.importedAt - b.importedAt);
}

export function neighbours(ordered: DocumentRecord[], id: string): { previous: DocumentRecord | null; next: DocumentRecord | null; position: number; total: number } {
  const at = ordered.findIndex((d) => d.id === id);
  return { previous: at > 0 ? ordered[at - 1] : null, next: at >= 0 && at < ordered.length - 1 ? ordered[at + 1] : null, position: at + 1, total: ordered.length };
}

export interface Placement {
  /** Put the files in this project. */
  projectId: string | null;
  /** Or make one with this name first. */
  create: { name: string; code: string | null } | null;
}

/**
 * Decides which project new files belong to, so that a model and its drawings
 * land together without a single question. A number in the file name decides;
 * otherwise files follow the project being looked at, or the others chosen
 * with them.
 */
export function placeFiles(
  files: { code: string | null; isModel: boolean; displayName: string }[],
  projects: ProjectRecord[],
  current: string | null,
): Placement[] {
  const byCode = new Map(projects.filter((p) => p.code !== null).map((p) => [p.code!, p.id]));
  const place = (code: string): Placement => ({ projectId: byCode.get(code) ?? null, create: byCode.has(code) ? null : { name: code, code } });
  const codes = [...new Set(files.map((f) => f.code).filter((c) => c !== null))];
  const models = files.filter((f) => f.isModel);
  return files.map((file): Placement => {
    if (current !== null) return { projectId: current, create: null };
    if (file.code !== null) return place(file.code);
    if (codes.length === 1) return place(codes[0]);
    // One model and some drawings chosen together are one project, named after the model.
    if (codes.length === 0 && models.length === 1 && files.length > 1) return { projectId: null, create: { name: models[0].displayName, code: null } };
    return { projectId: null, create: null };
  });
}
