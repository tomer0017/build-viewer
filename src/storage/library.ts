import { AppError } from '../domain/errors.ts';
import { INDEX_VERSION, type StoredIndex } from '../domain/model-index.ts';
import { database, putBytes, toBlob, toBuffer } from './db.ts';
import type { DocumentRecord, LinkRecord, ModelView, ProjectRecord, SheetView } from './types.ts';

const MIME = { ifc: 'application/x-step', ifczip: 'application/zip', pdf: 'application/pdf', dwg: 'application/acad' } as const;

/** Turns a full disk into an error the interface can explain. */
async function writing<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) {
    if (error instanceof AppError) throw error;
    const name = (error as Error)?.name ?? '';
    throw new AppError(name === 'QuotaExceededError' ? 'storage_full' : 'storage_failed', name);
  }
}

export async function readLibrary(): Promise<{ projects: ProjectRecord[]; documents: DocumentRecord[]; links: LinkRecord[] }> {
  const db = await database();
  const [projects, documents, links] = await Promise.all([db.getAll('projects'), db.getAll('documents'), db.getAll('links')]);
  return { projects, documents, links };
}

export const saveProject = (project: ProjectRecord) => writing(async () => (await database()).put('projects', project));
export const saveDocument = (document: DocumentRecord) => writing(async () => (await database()).put('documents', document));
export const saveLink = (link: LinkRecord) => writing(async () => (await database()).put('links', link));
export const removeLink = async (id: string) => (await database()).delete('links', id);

export async function removeProject(id: string): Promise<void> { await (await database()).delete('projects', id); }

/** Deletes a document and everything made from it, in one step: never half a plan. */
export async function removeDocument(id: string): Promise<void> {
  const db = await database();
  const tx = db.transaction(['documents', 'originals', 'models', 'indexes', 'thumbnails', 'views', 'links'], 'readwrite');
  const links = tx.objectStore('links');
  const [asSheet, asModel] = await Promise.all([links.index('bySheet').getAllKeys(id), links.index('byModel').getAllKeys(id)]);
  await Promise.all([
    tx.objectStore('documents').delete(id), tx.objectStore('originals').delete(id), tx.objectStore('models').delete(id),
    tx.objectStore('indexes').delete(id), tx.objectStore('thumbnails').delete(id), tx.objectStore('views').delete(id),
    ...[...asSheet, ...asModel].map((key) => links.delete(key)),
    tx.done,
  ]);
}

/** Removes what was made for a plan that is gone. A plan deleted at the moment its model was being stored would otherwise leave megabytes that nothing shows. */
export async function sweep(): Promise<void> {
  const db = await database();
  const tx = db.transaction(['documents', 'originals', 'models', 'indexes', 'thumbnails', 'views'], 'readwrite');
  const alive = new Set(await tx.objectStore('documents').getAllKeys());
  for (const name of ['originals', 'models', 'indexes', 'thumbnails', 'views'] as const) {
    const store = tx.objectStore(name);
    for (const key of await store.getAllKeys()) if (!alive.has(key)) await store.delete(key);
  }
  await tx.done;
}

/** The document and its file are written together, so a card never points at nothing. */
export const addDocument = (document: DocumentRecord, file: Blob) => writing(async () => {
  const db = await database();
  const bytes = file.slice(0, file.size, MIME[document.format]);
  await putBytes(async (value) => {
    const tx = db.transaction(['documents', 'originals'], 'readwrite');
    await Promise.all([tx.objectStore('originals').put(value, document.id), tx.objectStore('documents').put(document), tx.done]);
  }, bytes);
});

export const putOriginal = (id: string, file: Blob) => writing(async () => {
  const db = await database();
  await putBytes((value) => db.put('originals', value, id), file);
});

export async function original(document: DocumentRecord): Promise<Blob> {
  const stored = await (await database()).get('originals', document.id);
  if (!stored) throw new AppError('file_missing');
  return toBlob(stored, MIME[document.format]);
}
export async function hasOriginal(id: string): Promise<boolean> { return (await (await database()).count('originals', id)) > 0; }

export const putModel = (id: string, fragments: Uint8Array<ArrayBuffer>, index: StoredIndex) => writing(async () => {
  const db = await database();
  await putBytes(async (bytes) => {
    const tx = db.transaction(['models', 'indexes'], 'readwrite');
    await Promise.all([tx.objectStore('models').put({ version: INDEX_VERSION, bytes }, id), tx.objectStore('indexes').put(index, id), tx.done]);
  }, new Blob([fragments]));
});

/** Null when the model has to be prepared again: never prepared, evicted, or from an older format. */
export async function readModel(id: string): Promise<{ fragments: ArrayBuffer; index: StoredIndex } | null> {
  const db = await database();
  const [model, index] = await Promise.all([db.get('models', id), db.get('indexes', id)]);
  if (!model || index?.version !== INDEX_VERSION || model.version !== INDEX_VERSION) return null;
  return { fragments: await toBuffer(model.bytes), index };
}

/** Only the list of elements, without the shapes: enough to know which marks a model has. */
export async function readModelIndex(id: string): Promise<StoredIndex | null> {
  const index = await (await database()).get('indexes', id);
  return index?.version === INDEX_VERSION ? index : null;
}

export const putThumbnail = (id: string, image: Blob) => writing(async () => {
  const db = await database();
  await putBytes((value) => db.put('thumbnails', value, id), image);
});
export async function thumbnail(id: string): Promise<Blob | null> {
  const stored = await (await database()).get('thumbnails', id);
  return stored ? toBlob(stored, 'image/webp') : null;
}

export async function readView(id: string): Promise<ModelView | SheetView | null> { return (await (await database()).get('views', id)) ?? null; }
/** Losing a remembered view is no reason to bother anyone. */
export async function saveView(id: string, view: ModelView | SheetView): Promise<void> {
  try { await (await database()).put('views', view, id); } catch { /* the plan itself is safe */ }
}

export interface StorageState {
  used: number;
  quota: number | null;
  /** The browser promised not to clear this data on its own. */
  persistent: boolean;
  perDocument: Map<string, number>;
}

export async function storageState(documents: DocumentRecord[]): Promise<StorageState> {
  const db = await database();
  const perDocument = new Map<string, number>();
  let sum = 0;
  for (const document of documents) {
    const model = await db.get('models', document.id);
    const bytes = document.size + (model ? (model.bytes instanceof Blob ? model.bytes.size : model.bytes.byteLength) : 0);
    perDocument.set(document.id, bytes);
    sum += bytes;
  }
  const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
  const persistent = await navigator.storage?.persisted?.().catch(() => false) ?? false;
  return { used: Math.max(sum, 0), quota: estimate?.quota ?? null, persistent, perDocument };
}

/** Asks the browser to keep the plans even when the device runs low on space. */
export async function keepStorage(): Promise<boolean> {
  try { return (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false; } catch { return false; }
}

/** Stops an import before it starts when there is clearly no room for it. */
export async function checkRoom(bytes: number): Promise<void> {
  const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
  if (estimate?.quota === undefined || estimate.usage === undefined) return;
  if (estimate.quota - estimate.usage < bytes * 1.35) throw new AppError('storage_full');
}
