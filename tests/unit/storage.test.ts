import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import * as library from '../../src/storage/library.ts';
import type { DocumentRecord } from '../../src/storage/types.ts';
import { sampleModel } from './sample.ts';

const record = (id: string): DocumentRecord => ({
  id, projectId: null, kind: 'ifc', format: 'ifc', fileName: `${id}.ifc`, displayName: id, revision: null, tokens: [], size: 3, hash: id, importedAt: 1, openedAt: null, favorite: false,
  status: 'ready', error: null, attempts: 0, hasThumbnail: false, pages: null, elements: null, application: null, companionId: null,
});

describe('the library on the device', () => {
  beforeAll(async () => { await library.addDocument(record('a'), new Blob(['abc'])); await library.addDocument(record('b'), new Blob(['xyz'])); });

  it('gives back exactly the file that was put in', async () => { expect(await (await library.original(record('a'))).text()).toBe('abc'); expect(await library.hasOriginal('a')).toBe(true); });
  it('keeps a prepared model with its index', async () => {
    const { index } = await sampleModel();
    await library.putModel('a', new Uint8Array([1, 2, 3]), index);
    const stored = await library.readModel('a');
    expect(new Uint8Array(stored!.fragments)).toEqual(new Uint8Array([1, 2, 3]));
    expect(stored!.index.levels).toEqual(index.levels);
    expect(await library.readModel('b')).toBeNull();
  });
  it('asks for a new preparation after the stored format changed', async () => {
    const { index } = await sampleModel();
    await library.putModel('b', new Uint8Array([1]), { ...index, version: index.version - 1 });
    expect(await library.readModel('b')).toBeNull();
    expect(await library.readModelIndex('b')).toBeNull();
  });
  it('remembers a view', async () => { const view = { type: 'sheet' as const, page: 3, rotation: 90, zoom: 2, centerX: 1, centerY: 2 }; await library.saveView('a', view); expect(await library.readView('a')).toEqual(view); });
  it('counts what each plan uses', async () => { const { perDocument, used } = await library.storageState([record('a')]); expect(perDocument.get('a')).toBe(6); expect(used).toBe(6); });
  it('deletes a plan with everything made from it, and nothing else', async () => {
    await library.saveLink({ id: 'l1', sheetId: 's', modelId: 'a', mark: 'B12', state: 'confirmed', createdAt: 0 });
    await library.saveLink({ id: 'l2', sheetId: 's', modelId: 'b', mark: 'B12', state: 'confirmed', createdAt: 0 });
    await library.removeDocument('a');
    const { documents, links } = await library.readLibrary();
    expect(documents.map((d) => d.id)).toEqual(['b']);
    expect(links.map((l) => l.id)).toEqual(['l2']);
    expect(await library.readModel('a')).toBeNull();
    expect(await library.readView('a')).toBeNull();
    await expect(library.original(record('a'))).rejects.toMatchObject({ code: 'file_missing' });
    expect(await (await library.original(record('b'))).text()).toBe('xyz');
  });
  it('clears what was stored for a plan after it was deleted, and nothing else', async () => {
    const { index } = await sampleModel();
    await library.putModel('gone', new Uint8Array([1, 2, 3]), index);
    await library.putThumbnail('gone', new Blob(['picture']));
    await library.putThumbnail('b', new Blob(['picture']));
    await library.sweep();
    expect(await library.readModel('gone')).toBeNull();
    expect(await library.thumbnail('gone')).toBeNull();
    expect(await library.thumbnail('b')).not.toBeNull();
    expect(await (await library.original(record('b'))).text()).toBe('xyz');
  });
});
