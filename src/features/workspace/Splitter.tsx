import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';

export const RATIO = { least: 0.25, most: 0.75 } as const;
const within = (v: number) => Math.min(RATIO.most, Math.max(RATIO.least, v));

/** The bar between the model and the drawing. Drag it, or use the arrow keys. */
export function Splitter({ ratio, stacked, onChange }: { ratio: number; stacked: boolean; onChange: (ratio: number) => void }) {
  const { t } = useTranslation();
  const dragging = useRef(false);
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    const area = event.currentTarget.parentElement!.getBoundingClientRect();
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const along = stacked ? (event.clientY - area.top) / area.height : (event.clientX - area.left) / area.width;
    onChange(within(!stacked && rtl ? 1 - along : along));
  };
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const steps: Record<string, number> = stacked ? { ArrowUp: -0.05, ArrowDown: 0.05 } : { ArrowLeft: rtl ? 0.05 : -0.05, ArrowRight: rtl ? -0.05 : 0.05 };
    if (event.key in steps) { event.preventDefault(); onChange(within(ratio + steps[event.key])); }
    if (event.key === 'Enter' || event.key === 'Home') { event.preventDefault(); onChange(0.5); }
  };
  return (
    <div
      className={`splitter${stacked ? ' stacked' : ''}`} role="separator" tabIndex={0} aria-label={t('split.bar')} aria-orientation={stacked ? 'horizontal' : 'vertical'}
      aria-valuenow={Math.round(ratio * 100)} aria-valuemin={RATIO.least * 100} aria-valuemax={RATIO.most * 100} onKeyDown={keys}
      onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={move}
      onPointerUp={() => { dragging.current = false; }} onPointerCancel={() => { dragging.current = false; }} onDoubleClick={() => onChange(0.5)}
    ><span /></div>
  );
}
