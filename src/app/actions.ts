import { twinsOf } from '../domain/selection.ts';
import { visibleRows, type VisibilityState } from '../domain/visibility.ts';
import { i18next } from '../i18n/index.ts';
import type { LinkRecord } from '../storage/types.ts';
import { currentEngine } from '../viewer3d/session.ts';
import { useLibrary } from './library-store.ts';
import { useToast } from './toast-store.ts';
import { PLAIN_LOOK, selectedRow, useWorkspace } from './workspace-store.ts';

/** Remembers how things are now, and offers the way back in the message that follows. */
function withUndo(text: string, act: () => void): void {
  const { look, picked, modelId } = useWorkspace.getState();
  const camera = currentEngine()?.cameraState ?? null;
  act();
  useToast.getState().show(text, {
    label: i18next.t('common.undo'),
    run: () => {
      if (useWorkspace.getState().modelId !== modelId) return;
      useWorkspace.setState({ look, picked });
      if (camera) void currentEngine()?.restoreCamera(camera);
    },
  });
}

const shapeIds = (): number[] => {
  const s = useWorkspace.getState();
  const row = selectedRow(s);
  return row === null || !s.model ? [] : s.model.ids(s.model.shapesOf(row));
};

export function hideSelected(): void {
  const ids = shapeIds();
  if (ids.length === 0) return;
  withUndo(i18next.t('done.hidden'), () => {
    const { look, setVisibility, pick } = useWorkspace.getState();
    pick(null);
    setVisibility({ hidden: [...new Set([...look.visibility.hidden, ...ids])], isolated: look.visibility.isolated?.filter((id) => !ids.includes(id)) ?? null });
  });
}

/** Leaves the selected piece alone on the screen. Pressing it again brings the rest back. */
export function toggleIsolated(): void {
  const { look, setLook, setVisibility } = useWorkspace.getState();
  if (look.visibility.isolated) { setVisibility({ isolated: null }); return; }
  const ids = shapeIds();
  if (ids.length === 0) return;
  setLook({ ghost: false });
  setVisibility({ isolated: ids });
  focusSelected();
}

export function toggleGhost(): void {
  const { look, setLook } = useWorkspace.getState();
  setLook({ ghost: !look.ghost });
}

export function focusSelected(): void {
  const s = useWorkspace.getState();
  const row = selectedRow(s);
  if (row !== null) s.setFocus(row);
}

/** The next or previous piece with the same mark. */
export function stepTwin(by: number): void {
  const s = useWorkspace.getState();
  const row = selectedRow(s);
  if (row === null || !s.model) return;
  const twins = twinsOf(s.model, row);
  const at = twins.indexOf(row);
  s.goTo(twins[(at + by + twins.length) % twins.length]);
}

/** Back to the whole model: nothing hidden, cut or see-through, and all of it in view. */
export function showAll(): void {
  withUndo(i18next.t('done.showAll'), () => {
    useWorkspace.setState({ look: PLAIN_LOOK, picked: null, points: [], panel: null });
    void currentEngine()?.fitAll();
  });
}

export function goToRow(row: number): void {
  const { broughtBack } = useWorkspace.getState().goTo(row);
  if (broughtBack) useToast.getState().show(i18next.t('done.broughtBack'));
}

/** A person's answer about a drawing and a mark. Saved at once, and easy to take back. */
export async function answerLink(sheetId: string, modelId: string, mark: string, state: LinkRecord['state'] | 'removed'): Promise<void> {
  const { links, link, unlink } = useLibrary.getState();
  const before = links.find((l) => l.sheetId === sheetId && l.modelId === modelId && l.mark === mark);
  await (state === 'removed' ? unlink(sheetId, modelId, mark) : link(sheetId, modelId, mark, state));
  useToast.getState().show(i18next.t(state === 'confirmed' ? 'done.linked' : 'done.unlinked', { mark }), {
    label: i18next.t('common.undo'),
    run: () => void (before ? link(sheetId, modelId, mark, before.state) : unlink(sheetId, modelId, mark)),
  });
}

export function filterBy(change: Partial<VisibilityState>): void {
  const { setVisibility, setLook, focusVisible } = useWorkspace.getState();
  setVisibility({ isolated: null, ...change });
  if (change.level != null || change.axisFirst != null || change.axisSecond != null) {
    // Another floor or axis is another place in the building: go and look at it, in full colour.
    setLook({ ghost: false });
    focusVisible();
  }
  // A piece that is filtered out can't stay selected: its card would describe something nobody sees.
  const s = useWorkspace.getState();
  const row = selectedRow(s);
  if (row === null || !s.model) return;
  const shown = visibleRows(s.model, s.look.visibility);
  if (!s.model.shapesOf(row).some((r) => shown[r] === 1)) s.pick(null);
}
