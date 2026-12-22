import { useEffect, useMemo, useRef } from 'react';
import { selectedRow, useWorkspace } from '../../app/workspace-store.ts';
import { MarkTag } from '../../components/ui.tsx';
import { mainPartOf } from '../../domain/selection.ts';
import { currentEngine } from '../../viewer3d/session.ts';

/**
 * Hangs the selected piece's tag on it in the 3D view. A colour alone is easy
 * to miss: on a thin rod, among orange steel, or for eyes that don't tell
 * orange from green.
 */
export function PieceTag() {
  const { model, picked, scope, touched, panel } = useWorkspace();
  const row = selectedRow({ model, picked, scope });
  const holder = useRef<HTMLDivElement>(null);
  const mark = !model || row === null ? '' : model.text(row, scope === 'assembly' ? 'asmMark' : 'partMark') || model.text(row, 'asmMark') || model.text(row, 'partMark');
  const anchor = useMemo(() => {
    if (!model || row === null) return null;
    if (touched) return touched;
    const main = model.isAssembly(row) ? mainPartOf(model, row) ?? row : row;
    const box = model.boxOf(model.shapesOf(main)) ?? model.boxOf(model.shapesOf(row));
    return box && ([0, 1, 2].map((i) => (box[i] + box[i + 3]) / 2) as [number, number, number]);
  }, [model, row, touched]);
  const shown = mark !== '' && anchor !== null && panel !== 'measure';

  useEffect(() => {
    const engine = currentEngine();
    if (!engine || !shown) return;
    const at = engine.vector(anchor);
    return engine.onFrame(() => {
      const tag = holder.current;
      if (!tag) return;
      const { x, y, behind } = engine.project(at);
      // Inherited, not "visible": behind a drawing the whole pane is hidden, and the tag with it.
      tag.style.visibility = behind ? 'hidden' : 'inherit';
      tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });
  }, [anchor, shown]);

  if (!shown) return null;
  return <div className="piece-tag" ref={holder} aria-hidden data-testid="piece-tag"><i /><span><MarkTag mark={mark} selected /></span></div>;
}
