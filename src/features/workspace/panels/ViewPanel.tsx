import { Box, Expand, Focus, PanelTop, RectangleHorizontal, RectangleVertical, ZoomIn, ZoomOut } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { focusSelected } from '../../../app/actions.ts';
import { formatCount } from '../../../app/format.ts';
import { useWorkspace } from '../../../app/workspace-store.ts';
import { Button, Segmented, ToolButton } from '../../../components/ui.tsx';
import type { StandardView } from '../../../viewer3d/engine.ts';
import { currentEngine } from '../../../viewer3d/session.ts';
import { PanelFrame } from './PanelFrame.tsx';

export function ViewPanel() {
  const { t, i18n } = useTranslation();
  const model = useWorkspace((s) => s.model)!;
  const picked = useWorkspace((s) => s.picked);
  const quick = useWorkspace((s) => s.look.visibility.quick);
  const { setVisibility } = useWorkspace.getState();
  const [flat, setFlat] = useState(() => currentEngine()?.orthographic ?? false);
  const small = useMemo(() => { let n = 0; for (let r = 0; r < model.count; r++) if (model.has(r, 'small') && model.has(r, 'geometry')) n++; return n; }, [model]);
  const look = (view: StandardView) => void currentEngine()?.setView(view, null);

  return (
    <PanelFrame panel="view" title={t('view.title')}>
      <div className="tool-grid">
        <ToolButton icon={Box} label={t('view.3d')} onClick={() => look('3d')} />
        <ToolButton icon={PanelTop} label={t('view.top')} onClick={() => look('top')} />
        <ToolButton icon={RectangleHorizontal} label={t('view.front')} onClick={() => look('front')} />
        <ToolButton icon={RectangleVertical} label={t('view.side')} onClick={() => look('side')} />
      </div>
      <div className="button-row">
        <Button icon={Expand} onClick={() => void currentEngine()?.fitAll()}>{t('view.fitAll')}</Button>
        <Button icon={Focus} disabled={picked === null} onClick={focusSelected}>{t('view.fitSelected')}</Button>
      </div>
      <div className="button-row">
        <Button icon={ZoomIn} onClick={() => currentEngine()?.zoomBy(1.5)}>{t('view.closer')}</Button>
        <Button icon={ZoomOut} onClick={() => currentEngine()?.zoomBy(1 / 1.5)}>{t('view.further')}</Button>
      </div>
      <h3>{t('view.projection')}</h3>
      <Segmented
        label={t('view.projection')} className="full" value={flat ? 'flat' : 'deep'}
        options={[{ value: 'deep', text: t('view.perspective') }, { value: 'flat', text: t('view.orthographic') }]}
        onChange={(v) => { setFlat(v === 'flat'); void currentEngine()?.setOrthographic(v === 'flat'); }}
      />
      {small > 0 && (
        <>
          <h3>{t('view.amount')}</h3>
          <Segmented
            label={t('view.amount')} className="full" value={quick ? 'quick' : 'full'}
            options={[{ value: 'full', text: t('view.full') }, { value: 'quick', text: t('view.quick') }]}
            onChange={(v) => setVisibility({ quick: v === 'quick' })}
          />
          <p className="hint">{t('view.quickHint', { count: small, formatted: formatCount(small, i18n.language) })}</p>
        </>
      )}
    </PanelFrame>
  );
}
