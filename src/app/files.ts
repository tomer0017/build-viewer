import { original } from '../storage/library.ts';
import type { DocumentRecord } from '../storage/types.ts';

export const ACCEPT = '.ifc,.ifczip,.pdf,.dwg,application/pdf';

/** Opens the device's own file picker. On iPad, files the picker can't identify must stay selectable. */
export function chooseFiles(options: { multiple?: boolean; accept?: string } = {}): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = options.multiple ?? true;
    // iPadOS greys out .ifc and .dwg when a list of types is given, because it doesn't know them.
    const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!apple || options.accept) input.accept = options.accept ?? ACCEPT;
    input.style.display = 'none';
    input.dataset.testid = 'file-input';
    const finish = (files: File[]) => { input.remove(); resolve(files); };
    input.addEventListener('change', () => finish([...(input.files ?? [])]));
    input.addEventListener('cancel', () => finish([]));
    document.body.append(input);
    input.click();
  });
}

/** Hands back the file exactly as it was added, under its own name. */
export async function saveOriginal(document_: DocumentRecord): Promise<void> {
  const url = URL.createObjectURL(await original(document_));
  const link = document.createElement('a');
  link.href = url;
  link.download = document_.fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
