import { Download, FolderInput, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { saveOriginal } from '../../app/files.ts';
import { formatBytes } from '../../app/format.ts';
import { useLibrary } from '../../app/library-store.ts';
import { useToast } from '../../app/toast-store.ts';
import { Button, Dialog, Original } from '../../components/ui.tsx';
import type { DocumentRecord } from '../../storage/types.ts';

type Step = 'menu' | 'rename' | 'move' | 'delete';

/** Everything that can be done to one plan, in large buttons, one question at a time. */
export function DocumentMenu({ document, onClose, onDeleted }: { document: DocumentRecord; onClose: () => void; onDeleted?: () => void }) {
  const { t, i18n } = useTranslation();
  const [step, setStep] = useState<Step>('menu');
  const projects = useLibrary((s) => s.projects);
  const { update, removeDocument, createProject } = useLibrary.getState();
  const [name, setName] = useState(document.displayName);
  const [projectName, setProjectName] = useState('');
  const show = useToast((s) => s.show);

  const rename = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim()) void update(document.id, { displayName: name.trim() });
    onClose();
  };
  const move = async (projectId: string | null) => {
    await update(document.id, { projectId });
    onClose();
  };
  const moveToNew = async (event: FormEvent) => {
    event.preventDefault();
    if (projectName.trim()) await move((await createProject(projectName)).id);
  };

  const titles: Record<Step, string> = { menu: document.displayName, rename: t('menu.rename'), move: t('menu.move'), delete: t('menu.deleteTitle') };
  return (
    <Dialog title={titles[step]} onClose={onClose}>
      {step === 'menu' && (
        <div className="stack">
          <p className="file-name"><Original>{document.fileName}</Original> <span>{formatBytes(document.size, i18n.language)}</span></p>
          <Button icon={Pencil} onClick={() => setStep('rename')}>{t('menu.rename')}</Button>
          <Button icon={FolderInput} onClick={() => setStep('move')}>{t('menu.move')}</Button>
          <Button icon={Download} onClick={() => { void saveOriginal(document).catch(() => show(t('error.file_missing'))); onClose(); }}>{t('menu.saveOriginal')}</Button>
          <Button icon={Trash2} look="danger" onClick={() => setStep('delete')}>{t('menu.delete')}</Button>
        </div>
      )}
      {step === 'rename' && (
        <form className="stack" onSubmit={rename}>
          <label className="field"><span>{t('menu.displayName')}</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus dir="auto" /></label>
          <p className="hint">{t('menu.renameHint')} <Original>{document.fileName}</Original></p>
          <Button type="submit" look="primary">{t('common.save')}</Button>
        </form>
      )}
      {step === 'move' && (
        <div className="stack">
          {projects.map((p) => (
            <Button key={p.id} aria-pressed={p.id === document.projectId} onClick={() => void move(p.id)}><Original>{p.name}</Original></Button>
          ))}
          {document.projectId !== null && <Button onClick={() => void move(null)}>{t('library.noProject')}</Button>}
          <form className="row" onSubmit={(e) => void moveToNew(e)}>
            <label className="field grow"><span>{t('menu.newProject')}</span><input value={projectName} onChange={(e) => setProjectName(e.target.value)} maxLength={80} dir="auto" /></label>
            <Button type="submit" icon={FolderPlus}>{t('menu.create')}</Button>
          </form>
        </div>
      )}
      {step === 'delete' && (
        <div className="stack">
          <p>{t('menu.deleteText', { name: document.displayName })}</p>
          <Button look="danger" icon={Trash2} onClick={() => { void removeDocument(document.id).then(() => show(t('menu.deleted', { name: document.displayName }))); onClose(); onDeleted?.(); }}>{t('menu.deleteConfirm')}</Button>
          <Button onClick={onClose}>{t('common.keep')}</Button>
        </div>
      )}
    </Dialog>
  );
}
