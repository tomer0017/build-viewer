/// <reference lib="webworker" />
import { IfcImporter, SingleThreadedFragmentsModel } from '@thatopen/fragments';
import { IFCCONVERSIONBASEDUNIT } from 'web-ifc';
import { buildIndex } from '../domain/build-index.ts';
import { AppError, errorCode, type ErrorCode } from '../domain/errors.ts';
import type { StoredIndex } from '../domain/model-index.ts';
import { readSource } from './fragments-source.ts';
import { checkIfc } from './sniff.ts';
import { extractIfc } from './unzip.ts';

export interface ConvertRequest { file: Blob; zipped: boolean; wasmPath: string }
export type ConvertStage = 'reading' | 'converting' | 'indexing';
export type ConvertMessage =
  | { type: 'progress'; stage: ConvertStage; progress: number }
  | { type: 'done'; fragments: Uint8Array<ArrayBuffer>; index: StoredIndex; milliseconds: number }
  | { type: 'error'; code: ErrorCode; detail: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const send = (message: ConvertMessage, transfer: Transferable[] = []) => scope.postMessage(message, transfer);

/** The IFC itself is only alive in here: a large one must be out of memory before the index is built. */
async function readShapes({ file, zipped, wasmPath }: ConvertRequest): Promise<Uint8Array> {
  send({ type: 'progress', stage: 'reading', progress: 0 });
  const stored = new Uint8Array(await file.arrayBuffer());
  const bytes = zipped ? extractIfc(stored) : stored;
  checkIfc(bytes);

  send({ type: 'progress', stage: 'converting', progress: 0 });
  const importer = new IfcImporter();
  importer.wasm = { path: wasmPath, absolute: true };
  importer.parseOnce = true;
  // Winding is unreliable in many exports, and cut faces must not vanish in sections.
  importer.doubleSidedMaterials = true;
  importer.classes.abstract.add(IFCCONVERSIONBASEDUNIT);
  let shown = 0;
  return importer.process({
    bytes,
    progressCallback: (progress) => {
      if (progress - shown < 0.01) return;
      shown = progress;
      send({ type: 'progress', stage: 'converting', progress });
    },
  });
}

/** One model per worker: when it ends the worker is closed, and all of its memory with it. */
async function convert(request: ConvertRequest): Promise<void> {
  const started = performance.now();
  const fragments = await readShapes(request);
  send({ type: 'progress', stage: 'indexing', progress: 0 });
  const model = new SingleThreadedFragmentsModel('index', fragments);
  const source = readSource(model);
  if (source.physical.size === 0) throw new AppError('ifc_no_geometry');
  const index = buildIndex(source);
  model.dispose();

  // Storage and transfer need a buffer of exactly this size.
  const packed = fragments.byteLength === fragments.buffer.byteLength ? (fragments as Uint8Array<ArrayBuffer>) : fragments.slice() as Uint8Array<ArrayBuffer>;
  send({ type: 'done', fragments: packed, index, milliseconds: Math.round(performance.now() - started) }, [packed.buffer]);
}

scope.onmessage = (event: MessageEvent<ConvertRequest>) => {
  convert(event.data).catch((error: unknown) => {
    const code = errorCode(error);
    send({ type: 'error', code: code === 'unknown' ? 'conversion_failed' : code, detail: String((error as Error)?.message ?? error).slice(0, 300) });
  });
};
