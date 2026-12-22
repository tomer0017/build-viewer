import { i18next } from '../i18n/index.ts';
import type { DocumentRecord } from '../storage/types.ts';
import { useLibrary } from './library-store.ts';
import { useToast } from './toast-store.ts';

/** Written by scripts/sample/make.ts. The names carry the marks, so the drawings find their steel by themselves. */
const FILES = [
  { path: 'model.ifczip', name: '10417 - Sample platform.ifczip' },
  { path: 'beam.pdf', name: '10417-S-B12-R01 - Beam.pdf' },
  { path: 'column.pdf', name: '10417-S-K3-R00 - Column.pdf' },
] as const;

/** An invented steel platform with two drawings, to learn the app on before the real plans arrive. */
export async function addSample(): Promise<DocumentRecord | null> {
  try {
    const files = await Promise.all(FILES.map(async ({ path, name }) => {
      const answer = await fetch(`/sample/${path}`);
      if (!answer.ok) throw new Error(`sample ${answer.status}`);
      return new File([await answer.blob()], name);
    }));
    const { createProject, importFiles } = useLibrary.getState();
    const project = await createProject(i18next.t('library.sampleName'));
    const added = await importFiles(files, project.id);
    return added.find((d) => d.kind === 'ifc') ?? null;
  } catch {
    useToast.getState().show(i18next.t('error.unknown'));
    return null;
  }
}
