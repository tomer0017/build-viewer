import { AppError, errorCode } from '../domain/errors.ts';
import type { StoredIndex } from '../domain/model-index.ts';
import { VENDOR } from '../app/vendor.ts';
import type { ConvertMessage, ConvertRequest, ConvertStage } from './ifc.worker.ts';

export interface Converted { fragments: Uint8Array<ArrayBuffer>; index: StoredIndex; milliseconds: number }

/** Turns an IFC into something that opens in a second. Heavy, so it runs away from the interface. */
export function convertIfc(file: Blob, zipped: boolean, onProgress: (stage: ConvertStage, progress: number) => void, signal?: AbortSignal): Promise<Converted> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./ifc.worker.ts', import.meta.url), { type: 'module', name: 'ifc-import' });
    const finish = (settle: () => void) => {
      signal?.removeEventListener('abort', cancel);
      worker.terminate();
      settle();
    };
    const cancel = () => finish(() => reject(new AppError('cancelled')));
    if (signal?.aborted) return cancel();
    signal?.addEventListener('abort', cancel);

    worker.onmessage = ({ data }: MessageEvent<ConvertMessage>) => {
      if (data.type === 'progress') onProgress(data.stage, data.progress);
      else if (data.type === 'done') finish(() => resolve(data));
      else finish(() => reject(new AppError(data.code, data.detail)));
    };
    // A tab that runs out of memory kills the worker without a message of its own.
    worker.onerror = (event) => finish(() => {
      const code = errorCode(event.message ?? '');
      reject(new AppError(code === 'unknown' ? 'conversion_failed' : code, event.message));
    });
    worker.onmessageerror = () => finish(() => reject(new AppError('conversion_failed', 'message')));
    worker.postMessage({ file, zipped, wasmPath: VENDOR.webIfc } satisfies ConvertRequest);
  });
}
