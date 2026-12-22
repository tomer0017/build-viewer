import { RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useWorkspace } from '../../../app/workspace-store.ts';
import { Button, Original } from '../../../components/ui.tsx';
import { measure } from '../../../domain/measure.ts';
import { formatMeasured } from '../../../domain/units.ts';
import { PanelFrame } from './PanelFrame.tsx';

export function MeasurePanel() {
  const { t } = useTranslation();
  const model = useWorkspace((s) => s.model)!;
  const points = useWorkspace((s) => s.points);
  const { clearPoints } = useWorkspace.getState();
  const unit = model.index.units.length;
  const result = points.length === 2 ? measure(points[0], points[1]) : null;
  return (
    <PanelFrame panel="measure" title={t('measure.title')}>
      {!result && <p className="step" role="status">{t(points.length === 0 ? 'measure.first' : 'measure.second')}</p>}
      {result && (
        <div role="status" data-testid="measure-result">
          <p className="measured"><Original>{formatMeasured(result.distance, unit)}</Original></p>
          <dl className="facts">
            <div><dt>{t('measure.horizontal')}</dt><dd><Original>{formatMeasured(result.horizontal, unit)}</Original></dd></div>
            <div><dt>{t('measure.vertical')}</dt><dd><Original>{formatMeasured(result.vertical, unit)}</Original></dd></div>
          </dl>
        </div>
      )}
      {points.length > 0 && <Button icon={RotateCcw} onClick={clearPoints}>{t('measure.again')}</Button>}
      <p className="hint">{t('measure.warning')}</p>
    </PanelFrame>
  );
}
