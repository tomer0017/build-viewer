import type { PDFDocumentProxy } from 'pdfjs-dist';
import { VENDOR } from '../app/vendor.ts';
import { AppError } from '../domain/errors.ts';

export type Sheet = PDFDocumentProxy;

type Engine = typeof import('pdfjs-dist');
let engine: Promise<Engine> | null = null;

/** pdf.js is large, so it is only fetched when a drawing is first opened. */
function load(): Promise<Engine> {
  engine ??= (async () => {
    const [pdfjs, worker, renderer] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs') as Promise<Engine>,
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
      import('pdfjs-dist/legacy/build/pdf.renderer.min.mjs?url'),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    // Heavy drawings are painted on another thread, so buttons keep answering.
    pdfjs.GlobalWorkerOptions.rendererSrc = renderer.default;
    return pdfjs;
  })().catch((error: unknown) => { engine = null; throw error; });
  return engine;
}

export async function openSheet(file: Blob, options: { mainThread?: boolean } = {}): Promise<Sheet> {
  const pdfjs = await load();
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: `${VENDOR.pdfjs}cmaps/`,
    standardFontDataUrl: `${VENDOR.pdfjs}standard_fonts/`,
    iccUrl: `${VENDOR.pdfjs}iccs/`,
    wasmUrl: `${VENDOR.pdfjs}wasm/`,
    // A drawing is a picture here: no forms, no scripts, nothing fetched from its links.
    enableXfa: false,
    verbosity: 0,
    disableWorkerRendering: options.mainThread,
  });
  task.onPassword = () => { void task.destroy(); throw new AppError('pdf_password'); };
  try {
    return await task.promise;
  } catch (error) {
    const name = (error as Error)?.name ?? '';
    const message = String((error as Error)?.message ?? '');
    if (error instanceof AppError) throw error;
    if (/password/i.test(name + message)) throw new AppError('pdf_password');
    throw new AppError('pdf_invalid', name);
  }
}

export async function closeSheet(sheet: Sheet): Promise<void> { await sheet.loadingTask.destroy().catch(() => undefined); }

/** First page, for the library card. White where the page is white. */
export async function sheetPicture(sheet: Sheet, width: number, height: number): Promise<Blob | null> {
  const page = await sheet.getPage(1);
  const natural = page.getViewport({ scale: 1 });
  const scale = Math.min(width / natural.width, height / natural.height);
  const viewport = page.getViewport({ scale });
  const drawn = document.createElement('canvas');
  drawn.width = Math.max(1, Math.round(viewport.width));
  drawn.height = Math.max(1, Math.round(viewport.height));
  await page.render({ canvas: drawn, viewport, annotationMode: 1 }).promise;
  const picture = await new Promise<Blob | null>((resolve) => drawn.toBlob(resolve, 'image/webp', 0.86));
  drawn.width = drawn.height = 0;
  return picture;
}
