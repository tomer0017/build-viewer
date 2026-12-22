/// <reference lib="webworker" />
import { IfcImporter, SingleThreadedFragmentsModel } from '@thatopen/fragments';
import { IFCCONVERSIONBASEDUNIT } from 'web-ifc';
import { buildIndex } from '../domain/build-index.ts';
import { AppError, errorCode, type ErrorCode } from '../domain/errors.ts';
import type { StoredIndex } from '../domain/model-index.ts';
import { readSource } from './fragments-source.ts';
import { checkIfc } from './sniff.ts';
import { extractIfc } from './unzip.ts';

type Bytes = Uint8Array<ArrayBuffer>;
/** Two steps, and a worker of its own for each: what the parser took is only given back when its worker is closed. */
export type ConvertRequest =
  | { step: 'shapes'; file: Blob; zipped: boolean; wasmPath: string }
  | { step: 'index'; fragments: Bytes };
export type ConvertStage = 'reading' | 'converting' | 'indexing';
export type ConvertMessage =
  | { type: 'progress'; stage: ConvertStage; progress: number }
  | { type: 'shapes'; fragments: Bytes }
  | { type: 'index'; fragments: Bytes; index: StoredIndex }
  | { type: 'error'; code: ErrorCode; detail: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const send = (message: ConvertMessage, transfer: Transferable[] = []) => scope.postMessage(message, transfer);

/** The parser gets the file a piece at a time: a copy of all of it would take as much memory again. */
async function openSource(file: Blob, zipped: boolean): Promise<(from: number, size: number) => Uint8Array> {
  if (zipped) {
    const bytes = extractIfc(new Uint8Array(await file.arrayBuffer()));
    checkIfc(bytes);
    return (from, size) => bytes.subarray(from, from + size);
  }
  const reader = new FileReaderSync();
  const read = (from: number, size: number) => new Uint8Array(reader.readAsArrayBuffer(file.slice(from, from + size)));
  checkIfc(read(0, 256 * 1024), read(Math.max(0, file.size - 64 * 1024), 64 * 1024));
  return read;
}

async function readShapes({ file, zipped, wasmPath }: ConvertRequest & { step: 'shapes' }): Promise<void> {
  send({ type: 'progress', stage: 'reading', progress: 0 });
  const readCallback = await openSource(file, zipped);

  send({ type: 'progress', stage: 'converting', progress: 0 });
  const importer = new IfcImporter();
  importer.wasm = { path: wasmPath, absolute: true };
  importer.parseOnce = true;
  // Winding is unreliable in many exports, and cut faces must not vanish in sections.
  importer.doubleSidedMaterials = true;
  importer.classes.abstract.add(IFCCONVERSIONBASEDUNIT);
  let shown = 0;
  const made = await importer.process({
    readFromCallback: true,
    readCallback,
    progressCallback: (progress) => {
      if (progress - shown < 0.01) return;
      shown = progress;
      send({ type: 'progress', stage: 'converting', progress });
    },
  });
  // Storage and transfer need a buffer of exactly this size.
  const fragments = (made.byteLength === made.buffer.byteLength ? made : made.slice()) as Bytes;
  send({ type: 'shapes', fragments }, [fragments.buffer]);
}

function readIndex({ fragments }: ConvertRequest & { step: 'index' }): void {
  send({ type: 'progress', stage: 'indexing', progress: 0 });
  const model = new SingleThreadedFragmentsModel('index', fragments);
  const source = readSource(model);
  if (source.physical.size === 0) throw new AppError('ifc_no_geometry');
  const index = buildIndex(source);
  model.dispose();
  send({ type: 'index', fragments, index }, [fragments.buffer]);
}

scope.onmessage = async ({ data }: MessageEvent<ConvertRequest>) => {
  try {
    if (data.step === 'shapes') await readShapes(data);
    else readIndex(data);
  } catch (error) {
    const code = errorCode(error);
    send({ type: 'error', code: code === 'unknown' ? 'conversion_failed' : code, detail: String((error as Error)?.message ?? error).slice(0, 300) });
  }
};
