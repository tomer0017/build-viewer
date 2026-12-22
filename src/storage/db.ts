import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { StoredIndex } from '../domain/model-index.ts';
import type { DocumentRecord, LinkRecord, ProjectRecord, SheetView, ModelView } from './types.ts';

/** Bytes are kept as a Blob where the browser allows it, so they stay on disk until read. */
export type StoredBytes = Blob | ArrayBuffer;

interface Schema extends DBSchema {
  projects: { key: string; value: ProjectRecord };
  documents: { key: string; value: DocumentRecord; indexes: { byProject: string; byHash: string } };
  /** The file exactly as it was imported. */
  originals: { key: string; value: StoredBytes };
  /** Converted 3D model. Can always be made again from the original. */
  models: { key: string; value: { version: number; bytes: StoredBytes } };
  indexes: { key: string; value: StoredIndex };
  thumbnails: { key: string; value: StoredBytes };
  views: { key: string; value: ModelView | SheetView };
  links: { key: string; value: LinkRecord; indexes: { bySheet: string; byModel: string } };
  settings: { key: string; value: unknown };
}

export type Database = IDBPDatabase<Schema>;
const NAME = 'buildartlab';
/** Only ever add in an upgrade: people's drawings live here and have no other copy. */
const VERSION = 1;

let opening: Promise<Database> | null = null;

export function database(): Promise<Database> {
  opening ??= openDB<Schema>(NAME, VERSION, {
    upgrade(db, from) {
      if (from < 1) {
        db.createObjectStore('projects', { keyPath: 'id' });
        const documents = db.createObjectStore('documents', { keyPath: 'id' });
        documents.createIndex('byProject', 'projectId');
        documents.createIndex('byHash', 'hash');
        db.createObjectStore('originals');
        db.createObjectStore('models');
        db.createObjectStore('indexes');
        db.createObjectStore('thumbnails');
        db.createObjectStore('views');
        const links = db.createObjectStore('links', { keyPath: 'id' });
        links.createIndex('bySheet', 'sheetId');
        links.createIndex('byModel', 'modelId');
        db.createObjectStore('settings');
      }
    },
    // Another tab runs a newer version of the app: let it upgrade instead of blocking it.
    blocking(_current, _blocked, event) { (event.target as IDBDatabase).close(); opening = null; },
    terminated() { opening = null; },
  }).catch((error: unknown) => { opening = null; throw error; });
  return opening;
}

/** Private windows in older Safari refuse Blobs; plain memory works there. */
export async function putBytes(put: (value: StoredBytes) => Promise<unknown>, bytes: Blob): Promise<void> {
  try { await put(bytes); } catch (error) {
    if ((error as Error)?.name === 'QuotaExceededError') throw error;
    await put(await bytes.arrayBuffer());
  }
}

export async function toBuffer(stored: StoredBytes): Promise<ArrayBuffer> {
  return stored instanceof Blob ? stored.arrayBuffer() : stored;
}
export function toBlob(stored: StoredBytes, type: string): Blob {
  return stored instanceof Blob ? stored : new Blob([stored], { type });
}
