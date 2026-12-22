import { create } from 'zustand';
import { AppError, errorCode, type ErrorCode } from '../domain/errors.ts';
import { parseFileName, suggestDisplayName } from '../domain/filenames.ts';
import { placeFiles } from '../domain/projects.ts';
import { stripControls } from '../domain/text.ts';
import { convertIfc } from '../import/convert.ts';
import { dwgPreview } from '../import/dwg-preview.ts';
import { fingerprint } from '../import/fingerprint.ts';
import { LIMITS } from '../import/limits.ts';
import { checkFile, kindOf, type SourceFormat } from '../import/sniff.ts';
import { modelPicture, THUMBNAIL } from '../import/thumbnails.ts';
import * as library from '../storage/library.ts';
import { i18next } from '../i18n/index.ts';
import type { DocumentRecord, LinkRecord, ProjectRecord } from '../storage/types.ts';
import { closeSheet, openSheet, sheetPicture } from '../viewer2d/pdf.ts';
import { reportProblem } from './report.ts';
import { useToast } from './toast-store.ts';

export interface Job { stage: 'waiting' | 'reading' | 'converting' | 'indexing'; progress: number }
/** Something about a chosen file that the person should know. */
export interface ImportNotice { id: string; fileName: string; code: ErrorCode | 'duplicate'; documentId: string | null }

interface LibraryState {
  loaded: boolean;
  failure: ErrorCode | null;
  projects: ProjectRecord[];
  documents: DocumentRecord[];
  links: LinkRecord[];
  jobs: Record<string, Job>;
  notices: ImportNotice[];
  /** Files chosen and not yet stored. */
  receiving: number;

  load(): Promise<void>;
  importFiles(files: File[], projectId?: string | null): Promise<DocumentRecord[]>;
  cancel(id: string): void;
  retry(id: string): Promise<void>;
  dismissNotice(id: string): void;
  update(id: string, change: Partial<Pick<DocumentRecord, 'displayName' | 'favorite' | 'projectId' | 'companionId'>>): Promise<void>;
  /** Remembers when a plan was last looked at. */
  opened(id: string): void;
  /** Remembers that the picture of a model was made and stored. */
  pictured(id: string): Promise<void>;
  removeDocument(id: string): Promise<void>;
  createProject(name: string): Promise<ProjectRecord>;
  renameProject(id: string, name: string): Promise<void>;
  removeProject(id: string): Promise<void>;
  reorder(projectId: string, ids: string[]): Promise<void>;
  link(sheetId: string, modelId: string, mark: string | null, state: LinkRecord['state']): Promise<void>;
  unlink(sheetId: string, modelId: string, mark: string | null): Promise<void>;
}

const queue: string[] = [];
const running = new Map<string, AbortController>();
let working = false;
/** Tells other open tabs that the library changed. */
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('buildartlab-library');
const announce = () => channel?.postMessage('changed');

export const useLibrary = create<LibraryState>((set, get) => {
  /**
   * Changes happen one after the other and are stored before they are shown.
   * What is on screen is what a refresh would show, and a plan that was just
   * deleted is not written back by a change that was still on its way.
   */
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const done = last.then(work);
    last = done.catch(() => undefined);
    return done;
  };
  const show = (id: string, change: Partial<DocumentRecord>) => set((s) => ({ documents: s.documents.map((d) => (d.id === id ? { ...d, ...change } : d)) }));
  const patchDocument = (id: string, change: Partial<DocumentRecord>): Promise<DocumentRecord | null> => inTurn(async () => {
    const before = get().documents.find((d) => d.id === id);
    if (!before) return null;
    const after = { ...before, ...change };
    await library.saveDocument(after);
    show(id, change);
    announce();
    return after;
  });
  const setJob = (id: string, job: Job | null) => set((s) => {
    const jobs = { ...s.jobs };
    if (job) jobs[id] = job; else delete jobs[id];
    return { jobs };
  });
  const enqueue = (id: string) => {
    if (queue.includes(id) || running.has(id)) return;
    queue.push(id);
    setJob(id, { stage: 'waiting', progress: 0 });
    void work();
  };

  /** One file at a time: two large models at once would not fit in a tablet's memory. */
  async function work() {
    if (working) return;
    working = true;
    const lock = await navigator.wakeLock?.request('screen').catch(() => null);
    try {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        const next = id;
        const run = () => prepare(next);
        // Another tab may be preparing the same file; take turns instead of doing it twice.
        await (navigator.locks ? navigator.locks.request('buildartlab-import', run) : run());
        setJob(next, null);
      }
    } finally {
      working = false;
      void lock?.release().catch(() => undefined);
    }
  }

  async function prepare(id: string) {
    const document = (await library.readLibrary()).documents.find((d) => d.id === id);
    if (!document) return;
    if (document.status === 'ready') { set((s) => ({ documents: s.documents.map((d) => (d.id === id ? document : d)) })); return; }
    const controller = new AbortController();
    running.set(id, controller);
    try {
      await patchDocument(id, { attempts: document.attempts + 1, status: 'pending', error: null });
      const file = await library.original(document);
      let change: Partial<DocumentRecord> = {};
      if (document.kind === 'ifc') {
        setJob(id, { stage: 'reading', progress: 0.01 });
        const { fragments, index } = await convertIfc(file, document.format === 'ifczip', (stage, progress) => {
          setJob(id, { stage, progress: stage === 'reading' ? 0.03 : stage === 'converting' ? 0.05 + progress * 0.85 : 0.93 });
        }, controller.signal);
        setJob(id, { stage: 'indexing', progress: 0.97 });
        await library.putModel(id, fragments, index);
        change = { elements: index.flags.reduce((n, f) => n + (f & 1), 0), application: index.application || null };
      } else if (document.kind === 'pdf') {
        setJob(id, { stage: 'reading', progress: 0.3 });
        const sheet = await openSheet(file);
        try {
          change = { pages: sheet.numPages };
          const picture = await sheetPicture(sheet, THUMBNAIL.width, THUMBNAIL.height).catch(() => null);
          if (picture) { await library.putThumbnail(id, picture); change.hasThumbnail = true; }
        } finally { await closeSheet(sheet); }
      } else {
        const picture = await dwgPreview(file);
        if (picture) { await library.putThumbnail(id, picture); change = { hasThumbnail: true }; }
      }
      await patchDocument(id, { ...change, status: 'ready', error: null, attempts: 0 });
    } catch (error) {
      const code = errorCode(error);
      if (code === 'cancelled') await get().removeDocument(id);
      else {
        reportProblem(code);
        const failed = { status: 'failed', error: code, attempts: 0 } as const;
        // Even when the device is too full to store it, the card has to say so.
        await patchDocument(id, failed).catch(() => show(id, failed));
      }
    } finally { running.delete(id); }
  }

  const freshId = () => crypto.randomUUID();
  const notice = (fileName: string, code: ImportNotice['code'], documentId: string | null = null) =>
    set((s) => ({ notices: [...s.notices, { id: freshId(), fileName: stripControls(fileName), code, documentId }] }));

  const reload = () => inTurn(async () => {
    const { projects, documents, links } = await library.readLibrary();
    set({ projects, documents, links });
    return documents;
  });
  let reloading: ReturnType<typeof setTimeout> | undefined;
  channel?.addEventListener('message', () => { clearTimeout(reloading); reloading = setTimeout(() => { if (get().loaded) void reload(); }, 150); });

  return {
    loaded: false, failure: null, projects: [], documents: [], links: [], jobs: {}, notices: [], receiving: 0,

    async load() {
      if (get().loaded) return;
      try {
        const documents = await reload();
        set({ loaded: true, failure: null });
        void library.sweep().catch(() => undefined);
        for (const document of documents.filter((d) => d.status === 'pending')) {
          // It was being prepared when the browser went down, twice. Trying again would only repeat that.
          if (document.attempts >= 2) await patchDocument(document.id, { status: 'failed', error: 'out_of_memory', attempts: 0 });
          else enqueue(document.id);
        }
      } catch (error) {
        reportProblem('storage_failed');
        set({ loaded: true, failure: errorCode(error) === 'unknown' ? 'storage_failed' : errorCode(error) });
      }
    },

    async importFiles(files, projectId = null) {
      const chosen = files.slice(0, LIMITS.filesPerImport);
      set((s) => ({ receiving: s.receiving + chosen.length }));
      const done: DocumentRecord[] = [];
      try {
        const accepted: { file: File; format: SourceFormat; parsed: ReturnType<typeof parseFileName> }[] = [];
        for (const file of chosen) {
          try { accepted.push({ file, format: await checkFile(file), parsed: parseFileName(file.name) }); }
          catch (error) { notice(file.name, errorCode(error)); set((s) => ({ receiving: s.receiving - 1 })); }
        }
        const placements = placeFiles(accepted.map(({ parsed, format }) => ({ code: parsed.projectCode, isModel: kindOf(format) === 'ifc', displayName: suggestDisplayName(parsed) })), get().projects, projectId);
        const made = new Map<string, string>();

        for (const [i, { file, format, parsed }] of accepted.entries()) {
          try {
            const hash = await fingerprint(file);
            const known = get().documents.find((d) => d.hash === hash);
            if (known) {
              // Same file again. If the browser had cleared its contents, this brings them back.
              if (!(await library.hasOriginal(known.id))) await library.putOriginal(known.id, file);
              if (known.status === 'failed') await get().retry(known.id);
              notice(file.name, 'duplicate', known.id);
              done.push(known);
              continue;
            }
            await library.checkRoom(file.size);
            const { create: wanted } = placements[i];
            let target = placements[i].projectId;
            if (wanted) {
              const key = wanted.code ?? wanted.name;
              target = made.get(key) ?? null;
              if (!target) { const project = await makeProject(wanted.name, wanted.code); target = project.id; made.set(key, target); }
            }
            const document: DocumentRecord = {
              id: freshId(), projectId: target, kind: kindOf(format), format, fileName: stripControls(file.name), displayName: suggestDisplayName(parsed),
              revision: parsed.revision, tokens: parsed.tokens, size: file.size, hash, importedAt: Date.now(), openedAt: null, favorite: false,
              status: 'pending', error: null, attempts: 0, hasThumbnail: false, pages: null, elements: null, application: null, companionId: null,
            };
            await inTurn(async () => { await library.addDocument(document, file); set((s) => ({ documents: [...s.documents, document] })); });
            announce();
            done.push(document);
            enqueue(document.id);
          } catch (error) {
            const code = errorCode(error);
            reportProblem(code);
            notice(file.name, code);
          } finally { set((s) => ({ receiving: s.receiving - 1 })); }
        }
        if (done.length > 0) void library.keepStorage();
        return done;
      } finally { set((s) => ({ receiving: Math.max(0, s.receiving) })); }
    },

    cancel(id) {
      const at = queue.indexOf(id);
      if (at >= 0) { queue.splice(at, 1); setJob(id, null); void get().removeDocument(id); }
      running.get(id)?.abort();
    },

    async retry(id) {
      const document = await patchDocument(id, { status: 'pending', error: null, attempts: 0 });
      if (document) enqueue(id);
    },

    dismissNotice(id) { set((s) => ({ notices: s.notices.filter((n) => n.id !== id) })); },

    async update(id, change) {
      try { await patchDocument(id, change); }
      catch (error) { useToast.getState().show(i18next.t(errorCode(error) === 'storage_full' ? 'error.storage_full' : 'error.storage_failed')); }
    },
    opened(id) { void patchDocument(id, { openedAt: Date.now() }).catch(() => undefined); },
    async pictured(id) { await patchDocument(id, { hasThumbnail: true }); },

    async removeDocument(id) {
      const at = queue.indexOf(id);
      if (at >= 0) queue.splice(at, 1);
      running.get(id)?.abort();
      await inTurn(async () => {
        await library.removeDocument(id);
        set((s) => ({
          documents: s.documents.filter((d) => d.id !== id).map((d) => (d.companionId === id ? { ...d, companionId: null } : d)),
          links: s.links.filter((l) => l.sheetId !== id && l.modelId !== id),
          notices: s.notices.filter((n) => n.documentId !== id),
        }));
      });
      announce();
    },

    async createProject(name) { return makeProject(name, null); },

    async renameProject(id, name) {
      const project = get().projects.find((p) => p.id === id);
      if (!project || !name.trim()) return;
      const after = { ...project, name: name.trim() };
      await inTurn(async () => { await library.saveProject(after); set((s) => ({ projects: s.projects.map((p) => (p.id === id ? after : p)) })); });
      announce();
    },

    /** Removes the grouping only. The plans in it move to "no project". */
    async removeProject(id) {
      for (const document of get().documents.filter((d) => d.projectId === id)) await patchDocument(document.id, { projectId: null });
      await inTurn(async () => { await library.removeProject(id); set((s) => ({ projects: s.projects.filter((p) => p.id !== id) })); });
      announce();
    },

    async reorder(projectId, ids) {
      const project = get().projects.find((p) => p.id === projectId);
      if (!project) return;
      const after = { ...project, order: ids };
      // Shown first, so that pressing "earlier" several times quickly counts every time.
      set((s) => ({ projects: s.projects.map((p) => (p.id === projectId ? after : p)) }));
      await inTurn(() => library.saveProject(after));
      announce();
    },

    async link(sheetId, modelId, mark, state) {
      const known = get().links.find((l) => l.sheetId === sheetId && l.modelId === modelId && l.mark === mark);
      const record: LinkRecord = { id: known?.id ?? freshId(), sheetId, modelId, mark, state, createdAt: Date.now() };
      await inTurn(async () => { await library.saveLink(record); set((s) => ({ links: [...s.links.filter((l) => l.id !== record.id), record] })); });
      announce();
    },

    async unlink(sheetId, modelId, mark) {
      const known = get().links.find((l) => l.sheetId === sheetId && l.modelId === modelId && l.mark === mark);
      if (!known) return;
      await inTurn(async () => { await library.removeLink(known.id); set((s) => ({ links: s.links.filter((l) => l.id !== known.id) })); });
      announce();
    },
  };

  async function makeProject(name: string, code: string | null): Promise<ProjectRecord> {
    const project: ProjectRecord = { id: freshId(), name: name.trim(), code, createdAt: Date.now(), order: [] };
    await inTurn(async () => { await library.saveProject(project); set((s) => ({ projects: [...s.projects, project] })); });
    announce();
    return project;
  }
});

/** Models get their picture while the library is on screen, so opening one is never slowed down. */
const tried = new Set<string>();
let picturing = false;
export async function makePictures(stillWanted: () => boolean): Promise<void> {
  if (picturing) return;
  picturing = true;
  try {
    for (;;) {
      const next = useLibrary.getState().documents.find((d) => d.kind === 'ifc' && d.status === 'ready' && !d.hasThumbnail && !tried.has(d.id));
      if (!next || !stillWanted() || working) return;
      tried.add(next.id);
      try {
        const model = await library.readModel(next.id);
        const picture = model && await modelPicture(model.fragments, next.id);
        if (!picture) continue;
        await library.putThumbnail(next.id, picture);
        await useLibrary.getState().pictured(next.id);
      } catch (error) { if (error instanceof AppError && error.code === 'graphics_unavailable') return; }
    }
  } finally { picturing = false; }
}
