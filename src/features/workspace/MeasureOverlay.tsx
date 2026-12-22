import { useEffect, useRef } from 'react';
import { useWorkspace } from '../../app/workspace-store.ts';
import { measure } from '../../domain/measure.ts';
import { formatMeasured } from '../../domain/units.ts';
import { currentEngine } from '../../viewer3d/session.ts';

/** The measuring line. It follows the model frame by frame, so it is moved directly and not through React. */
export function MeasureOverlay() {
  const points = useWorkspace((s) => s.points);
  const unit = useWorkspace((s) => s.model?.index.units.length ?? 'mm');
  const line = useRef<SVGLineElement>(null);
  const ends = [useRef<SVGCircleElement>(null), useRef<SVGCircleElement>(null)];
  const label = useRef<HTMLDivElement>(null);
  const [end0, end1] = ends;

  useEffect(() => {
    const engine = currentEngine();
    if (!engine || points.length === 0) return;
    return engine.onFrame(() => {
      const at = points.map((p) => engine.project(engine.vector(p)));
      [end0, end1].forEach((ref, i) => {
        const p = at[i];
        ref.current?.setAttribute('visibility', p && !p.behind ? 'inherit' : 'hidden');
        if (p) { ref.current?.setAttribute('cx', String(p.x)); ref.current?.setAttribute('cy', String(p.y)); }
      });
      const both = at.length === 2 && !at[0].behind && !at[1].behind;
      line.current?.setAttribute('visibility', both ? 'inherit' : 'hidden');
      if (label.current) label.current.style.visibility = both ? 'inherit' : 'hidden';
      if (!both) return;
      for (const [name, value] of [['x1', at[0].x], ['y1', at[0].y], ['x2', at[1].x], ['y2', at[1].y]] as const) line.current?.setAttribute(name, String(value));
      if (label.current) label.current.style.transform = `translate(${(at[0].x + at[1].x) / 2}px, ${(at[0].y + at[1].y) / 2}px) translate(-50%, -140%)`;
    });
  }, [points, end0, end1]);

  if (points.length === 0) return null;
  return (
    <div className="measure-layer" aria-hidden dir="ltr">
      <svg><line ref={line} /><circle ref={end0} r={8} /><circle ref={end1} r={8} /></svg>
      <div ref={label} className="measure-label">{points.length === 2 && formatMeasured(measure(points[0], points[1]).distance, unit)}</div>
    </div>
  );
}
