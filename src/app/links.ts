import { useEffect, useMemo, useState } from 'react';
import { linkSheets, type SheetLink } from '../domain/links.ts';
import { ModelData } from '../domain/model.ts';
import { orderedDocuments } from '../domain/projects.ts';
import { readModelIndex } from '../storage/library.ts';
import type { DocumentRecord } from '../storage/types.ts';
import { useLibrary } from './library-store.ts';
import { useWorkspace } from './workspace-store.ts';

/** Drawings of the model's project, and the marks they go with. */
export function useModelLinks(modelId: string | null, model: ModelData | null): SheetLink[] {
  const documents = useLibrary((s) => s.documents);
  const links = useLibrary((s) => s.links);
  return useMemo(() => {
    const own = documents.find((d) => d.id === modelId);
    if (!own || !model) return [];
    return linkSheets(model, own.id, documents.filter((d) => d.kind !== 'ifc' && d.projectId === own.projectId), links, own.projectId !== null);
  }, [documents, links, model, modelId]);
}

/** Lists of marks are kept for models that were opened or asked about, newest last. */
const cache = new Map<string, ModelData>();
async function modelData(id: string): Promise<ModelData | null> {
  const open = useWorkspace.getState();
  if (open.modelId === id && open.model) return open.model;
  const known = cache.get(id);
  if (known) return known;
  const index = await readModelIndex(id);
  if (!index) return null;
  const data = new ModelData(index);
  cache.set(id, data);
  if (cache.size > 2) cache.delete(cache.keys().next().value!);
  return data;
}

export interface SheetMatch { model: DocumentRecord; link: SheetLink; rows: number[] }

/** The steel a drawing shows, looked up in the models of its own project. */
export function useSheetMatches(sheet: DocumentRecord | null, active: boolean): SheetMatch[] {
  const documents = useLibrary((s) => s.documents);
  const links = useLibrary((s) => s.links);
  const [matches, setMatches] = useState<{ sheet: string; list: SheetMatch[] }>({ sheet: '', list: [] });
  const openModel = useWorkspace((s) => s.model);

  useEffect(() => {
    if (!sheet || !active) return;
    let gone = false;
    const models = documents.filter((d) => d.kind === 'ifc' && d.status === 'ready' && d.projectId === sheet.projectId).slice(0, 6);
    void (async () => {
      const list: SheetMatch[] = [];
      for (const model of models) {
        const data = await modelData(model.id).catch(() => null);
        if (gone) return;
        if (!data) continue;
        for (const link of linkSheets(data, model.id, [sheet], links, sheet.projectId !== null)) {
          const key = link.mark === null ? '' : data.normal[data.index.strings.indexOf(link.mark)] ?? '';
          list.push({ model, link, rows: key ? data.marks.assembly.get(key) ?? data.marks.part.get(key) ?? [] : [] });
        }
      }
      if (!gone) setMatches({ sheet: sheet.id, list });
    })();
    return () => { gone = true; };
  }, [sheet, active, documents, links, openModel]);

  return sheet && matches.sheet === sheet.id ? matches.list : [];
}

/** The model to show beside a drawing: a linked one, or the most recently used in the project. */
export function modelFor(sheet: DocumentRecord, matches: SheetMatch[]): string | null {
  const linked = matches.find((m) => m.link.state === 'confirmed') ?? matches.find((m) => m.link.state === 'likely') ?? matches[0];
  if (linked) return linked.model.id;
  if (sheet.projectId === null) return null;
  const { documents, projects } = useLibrary.getState();
  const own = orderedDocuments(documents, projects.find((p) => p.id === sheet.projectId) ?? null).filter((d) => d.kind === 'ifc');
  return [...own].sort((a, b) => (b.openedAt ?? 0) - (a.openedAt ?? 0))[0]?.id ?? null;
}
