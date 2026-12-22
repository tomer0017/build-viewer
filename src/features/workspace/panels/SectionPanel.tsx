import { FlipHorizontal2, Minus, Plus, Target, X } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { selectedRow, useWorkspace } from '../../../app/workspace-store.ts';
import { Button, Check, IconButton, Original } from '../../../components/ui.tsx';
import { formatElevation, formatMeasured } from '../../../domain/units.ts';
import type { SectionAxis, SectionState } from '../../../storage/types.ts';
import { PanelFrame } from './PanelFrame.tsx';

const AXES: SectionAxis[] = ['y', 'x', 'z'];
const INDEX = { x: 0, y: 1, z: 2 } as const;

export function SectionPanel() {
  const { t } = useTranslation();
  const model = useWorkspace((s) => s.model)!;
  const sections = useWorkspace((s) => s.look.sections);
  const selected = useWorkspace(selectedRow);
  const { setLook } = useWorkspace.getState();
  const box = useMemo(() => model.boxOf(model.index.parent.keys()) ?? [0, 0, 0, 1, 1, 1], [model]);
  const replace = (axis: SectionAxis, change: Partial<SectionState> | null) => {
    const rest = sections.filter((s) => s.axis !== axis);
    const own = sections.find((s) => s.axis === axis) ?? { axis, at: 0, flipped: false };
    setLook({ sections: change === null ? rest : [...rest, { ...own, ...change }] });
  };
  const middleOf = (axis: SectionAxis, corners: number[]) => (corners[INDEX[axis]] + corners[INDEX[axis] + 3]) / 2;
  const chosen = selected === null ? null : model.boxOf(model.shapesOf(selected));

  return (
    <PanelFrame panel="section" title={t('section.title')}>
      <p className="hint">{t('section.hint')}</p>
      {AXES.map((axis) => {
        const [low, high] = [box[INDEX[axis]], box[INDEX[axis] + 3]];
        const own = sections.find((s) => s.axis === axis);
        const name = t(`section.${axis}`);
        const say = (at: number) => (axis === 'y' ? formatElevation(at + model.index.elevationOffset) : formatMeasured(at - low, model.index.units.length));
        const move = (at: number) => replace(axis, { at: Math.min(high, Math.max(low, at)) });
        return (
          <div key={axis} className="section-axis">
            <Check label={name} checked={own !== undefined} onChange={(on) => replace(axis, on ? { at: chosen ? middleOf(axis, chosen) : (low + high) / 2 } : null)} />
            {own && (
              <>
                <output className="section-at">{t(axis === 'y' ? 'section.height' : 'section.distance')} <Original>{say(own.at)}</Original></output>
                <div className="slider-row">
                  <IconButton icon={Minus} label={t('section.back', { name })} onClick={() => move(own.at - 0.1)} />
                  <input type="range" min={low} max={high} step={0.01} value={own.at} onChange={(e) => move(Number(e.target.value))} aria-label={name} aria-valuetext={say(own.at)} />
                  <IconButton icon={Plus} label={t('section.forward', { name })} onClick={() => move(own.at + 0.1)} />
                </div>
                <div className="button-row">
                  <Button icon={FlipHorizontal2} onClick={() => replace(axis, { flipped: !own.flipped })}>{t('section.flip')}</Button>
                  {chosen && <Button icon={Target} onClick={() => replace(axis, { at: middleOf(axis, chosen) })}>{t('section.atSelected')}</Button>}
                </div>
              </>
            )}
          </div>
        );
      })}
      {sections.length > 0 && <Button icon={X} onClick={() => setLook({ sections: [] })}>{t('section.clear')}</Button>}
    </PanelFrame>
  );
}
