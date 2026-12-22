import { AppError, errorCode } from '../domain/errors.ts';
import type { StoredIndex } from '../domain/model-index.ts';
import { VENDOR } from '../app/vendor.ts';
import type { ConvertMessage, ConvertRequest, ConvertStage } from './ifc.worker.ts';

export interface Converted { fragments: Uint8Array<ArrayBuffer>; index: StoredIndex }
type OnProgress = (stage: ConvertStage, progress: number) => void;
type Finished<T extends ConvertMessage['type']> = Extract<ConvertMessage, { type: T }>;

/** Runs one step in a new worker, and closes the worker whatever happens: all of its memory goes with it. */
function runStep<T extends 'shapes' | 'index'>(type: T, request: ConvertRequest, transfer: Transferable[], onProgress: OnProgress, signal?: AbortSignal): Promise<Finished<T>> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new AppError('cancelled'));
    const worker = new Worker(new URL('./ifc.worker.ts', import.meta.url), { type: 'module', name: `ifc-${type}` });
    const finish = (settle: () => void) => {
      signal?.removeEventListener('abort', cancel);
      worker.terminate();
      settle();
    };
    const cancel = () => finish(() => reject(new AppError('cancelled')));
    signal?.addEventListener('abort', cancel);

    worker.onmessage = ({ data }: MessageEvent<ConvertMessage>) => {
      if (data.type === 'progress') onProgress(data.stage, data.progress);
      else if (data.type === 'error') finish(() => reject(new AppError(data.code, data.detail)));
      else finish(() => resolve(data as Finished<T>));
    };
    // A tab that runs out of memory kills the worker without a message of its own.
    worker.onerror = (event) => finish(() => {
      const code = errorCode(event.message ?? '');
      reject(new AppError(code === 'unknown' ? 'conversion_failed' : code, event.message));
    });
    worker.onmessageerror = () => finish(() => reject(new AppError('conversion_failed', 'message')));
    worker.postMessage(request, transfer);
  });
}

/** Turns an IFC into something that opens in a second. Heavy, so it runs away from the interface. */
export async function convertIfc(file: Blob, zipped: boolean, onProgress: OnProgress, signal?: AbortSignal): Promise<Converted> {
  const shapes = await runStep('shapes', { step: 'shapes', file, zipped, wasmPath: VENDOR.webIfc }, [], onProgress, signal);
  const { fragments, index } = await runStep('index', { step: 'index', fragments: shapes.fragments }, [shapes.fragments.buffer], onProgress, signal);
  return { fragments, index };
}
