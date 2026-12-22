import { Box, FolderOpen, HardDrive, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { chooseFiles } from '../../app/files.ts';
import { makePictures, useLibrary } from '../../app/library-store.ts';
import { navigate, viewPath } from '../../app/router.ts';
import { addSample } from '../../app/sample.ts';
import { Button, Dialog, IconButton, Original, Segmented } from '../../components/ui.tsx';
import { Logo } from '../../components/Logo.tsx';
import { orderedDocuments } from '../../domain/projects.ts';
import { naturalCompare, normalize, queryWords } from '../../domain/text.ts';
import { LANGUAGES, setLanguage, type Language } from '../../i18n/index.ts';
import { AppNotice } from '../../pwa/AppNotice.tsx';
import type { DocumentRecord, ProjectRecord } from '../../storage/types.ts';
import { DocumentCard } from './DocumentCard.tsx';
import { DocumentMenu } from './DocumentMenu.tsx';
import { StorageDialog } from './StorageDialog.tsx';

const RECENT = 4;

export function LibraryPage() {
  const { t, i18n } = useTranslation();
  const { documents, projects, notices, receiving, loaded, failure, jobs } = useLibrary();
  const { importFiles, dismissNotice } = useLibrary.getState();
  const [query, setQuery] = useState('');
  const wanted = useDeferredValue(query);
  const [menu, setMenu] = useState<DocumentRecord | null>(null);
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [storage, setStorage] = useState(false);
  const [dropping, setDropping] = useState(false);

  const add = async (files: File[], projectId: string | null = null) => {
    if (files.length === 0) return;
    const added = await importFiles(files, projectId);
    // One file means "I want to look at this". Several means "put these away for me".
    if (files.length === 1 && added.length === 1) navigate(viewPath(added[0].id));
  };
  const choose = async (projectId: string | null = null) => add(await chooseFiles(), projectId);

  const addRef = useRef(add);
  useEffect(() => { addRef.current = add; });
  useEffect(() => {
    let depth = 0;
    const carriesFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;
    const enter = (e: DragEvent) => { if (carriesFiles(e)) { depth++; setDropping(true); } };
    const leave = (e: DragEvent) => { if (carriesFiles(e) && --depth <= 0) { depth = 0; setDropping(false); } };
    const over = (e: DragEvent) => { if (carriesFiles(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDropping(false);
      void addRef.current([...(e.dataTransfer?.files ?? [])]);
    };
    const events = [['dragenter', enter], ['dragleave', leave], ['dragover', over], ['drop', drop]] as const;
    for (const [type, handler] of events) window.addEventListener(type, handler);
    return () => { for (const [type, handler] of events) window.removeEventListener(type, handler); };
  }, []);

  // Pictures of new models are taken here, while nothing else needs the graphics chip.
  const waiting = documents.some((d) => d.kind === 'ifc' && d.status === 'ready' && !d.hasThumbnail);
  const idle = Object.keys(jobs).length === 0;
  useEffect(() => {
    if (!waiting || !idle) return;
    let here = true;
    const timer = setTimeout(() => void makePictures(() => here), 400);
    return () => { here = false; clearTimeout(timer); };
  }, [waiting, idle]);

  const nameOf = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects]);
  const found = useMemo(() => {
    const words = queryWords(wanted);
    if (words.length === 0) return null;
    return documents
      .filter((d) => { const text = normalize(`${d.displayName} ${d.fileName} ${nameOf.get(d.projectId ?? '') ?? ''} ${d.revision ?? ''}`); return text.includes(words.join('')) || words.every((w) => text.includes(w)); })
      .sort((a, b) => (b.openedAt ?? 0) - (a.openedAt ?? 0) || naturalCompare(a.displayName, b.displayName));
  }, [documents, nameOf, wanted]);
  const recent = useMemo(() => documents.filter((d) => d.openedAt !== null).sort((a, b) => b.openedAt! - a.openedAt!).slice(0, RECENT), [documents]);
  const favorites = useMemo(() => documents.filter((d) => d.favorite).sort((a, b) => naturalCompare(a.displayName, b.displayName)), [documents]);
  const groups = useMemo(() => [...projects]
    .sort((a, b) => naturalCompare(a.name, b.name))
    .map((p) => ({ project: p as ProjectRecord | null, documents: orderedDocuments(documents, p) }))
    .concat([{ project: null, documents: orderedDocuments(documents, null) }])
    .filter((g) => g.project !== null || g.documents.length > 0), [documents, projects]);

  const cards = (list: DocumentRecord[]) => <div className="cards">{list.map((d) => <DocumentCard key={d.id} document={d} onMenu={setMenu} />)}</div>;
  const empty = loaded && documents.length === 0 && receiving === 0;

  return (
    <div className="library">
      <header className="library-head">
        <Logo />
        <Segmented
          label={t('app.language')} value={i18n.language as Language} onChange={setLanguage} className="languages"
          options={LANGUAGES.map((l) => ({ value: l.code, text: l.name, lang: l.code }))}
        />
      </header>

      <main className="library-main">
        <h1 className="visually-hidden">{t('library.title')}</h1>
        <div className={`library-start${empty ? ' first-time' : ''}`}>
          {empty && <div className="welcome"><h2>{t('library.emptyTitle')}</h2><p>{t('library.emptyText')}</p></div>}
          <Button look="primary" className="open-new" icon={Plus} onClick={() => void choose()}>
            {t('library.openNew')}<small>{t('library.formats')}</small>
          </Button>
          {!empty && (
            <div className="search-box">
              <Search aria-hidden size={24} />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('library.search')} aria-label={t('library.search')} enterKeyHint="search" dir={query ? 'auto' : undefined} />
              {query && <IconButton icon={X} label={t('common.clear')} onClick={() => setQuery('')} />}
            </div>
          )}
        </div>
        {empty && <p className="privacy">{t('library.privacy')}</p>}
        {empty && <Button look="quiet" className="try-sample" icon={Box} onClick={() => void addSample().then((plan) => plan && navigate(viewPath(plan.id)))}>{t('library.trySample')}</Button>}

        {failure && <p className="banner problem" role="alert">{t(`error.${failure}`)}</p>}
        {receiving > 0 && <p className="banner" role="status">{t('library.receiving', { count: receiving })}</p>}
        {notices.length > 0 && (
          <ul className="notices" aria-label={t('library.notices')}>
            {notices.map((n) => (
              <li key={n.id} className={n.code === 'duplicate' ? 'banner' : 'banner problem'} role={n.code === 'duplicate' ? 'status' : 'alert'}>
                <span className="grow"><strong><Original>{n.fileName}</Original></strong> {n.code === 'duplicate' ? t('library.duplicate') : t(`error.${n.code}`)}</span>
                {n.documentId && <Button icon={FolderOpen} onClick={() => { dismissNotice(n.id); navigate(viewPath(n.documentId!)); }}>{t('common.open')}</Button>}
                <IconButton icon={X} label={t('common.close')} onClick={() => dismissNotice(n.id)} />
              </li>
            ))}
          </ul>
        )}

        {found ? (
          <section aria-label={t('library.results')}>
            <h2>{t('library.resultCount', { count: found.length })}</h2>
            {found.length > 0 ? cards(found) : <p className="hint">{t('library.nothingFound')}</p>}
          </section>
        ) : (
          <>
            {documents.length > RECENT && recent.length > 0 && <section><h2>{t('library.recent')}</h2>{cards(recent)}</section>}
            {favorites.length > 0 && <section><h2>{t('library.favorites')}</h2>{cards(favorites)}</section>}
            {groups.map(({ project: p, documents: list }) => (
              <section key={p?.id ?? 'none'} className="project">
                <div className="project-head">
                  <h2>{p ? <Original>{p.name}</Original> : t(projects.length > 0 ? 'library.noProject' : 'library.plans')} {list.length > 0 && <span className="amount">{t('library.count', { count: list.length })}</span>}</h2>
                  {p && (
                    <div className="project-tools">
                      <Button look="quiet" icon={Plus} onClick={() => void choose(p.id)}>{t('library.addToProject')}</Button>
                      <IconButton icon={Pencil} label={t('project.edit', { name: p.name })} onClick={() => setProject(p)} />
                    </div>
                  )}
                </div>
                {list.length > 0 ? cards(list) : <p className="hint">{t('project.empty')}</p>}
              </section>
            ))}
          </>
        )}
      </main>

      <footer className="library-foot">
        {!empty && <p>{t('library.privacy')}</p>}
        {!empty && <Button look="quiet" icon={HardDrive} onClick={() => setStorage(true)}>{t('storage.title')}</Button>}
        <p className="credits">BuildArtLab {__APP_VERSION__}. {t('app.credits')} <a href="/licenses.txt" target="_blank" rel="noreferrer">{t('app.licenses')}</a></p>
      </footer>
      <AppNotice />

      {dropping && <div className="drop-here" aria-hidden><Plus size={56} /><strong>{t('library.drop')}</strong></div>}
      {storage && <StorageDialog onClose={() => setStorage(false)} onDelete={(d) => { setStorage(false); setMenu(d); }} />}
      {menu && <DocumentMenu key={menu.id} document={documents.find((d) => d.id === menu.id) ?? menu} onClose={() => setMenu(null)} />}
      {project && <ProjectDialog project={project} onClose={() => setProject(null)} />}
    </div>
  );
}

function ProjectDialog({ project, onClose }: { project: ProjectRecord; onClose: () => void }) {
  const { t } = useTranslation();
  const { renameProject, removeProject } = useLibrary.getState();
  const [name, setName] = useState(project.name);
  const save = (event: FormEvent) => { event.preventDefault(); void renameProject(project.id, name); onClose(); };
  return (
    <Dialog title={t('project.title')} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="field"><span>{t('project.name')}</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} dir="auto" autoFocus /></label>
        <Button type="submit" look="primary">{t('common.save')}</Button>
        <Button look="danger" icon={Trash2} onClick={() => { void removeProject(project.id); onClose(); }}>{t('project.remove')}</Button>
        <p className="hint">{t('project.removeHint')}</p>
      </form>
    </Dialog>
  );
}
