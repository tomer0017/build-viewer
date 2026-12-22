import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { filterBy } from '../../../app/actions.ts';
import { formatCount } from '../../../app/format.ts';
import { useWorkspace } from '../../../app/workspace-store.ts';
import { Check, Original } from '../../../components/ui.tsx';
import { ROLES } from '../../../domain/model-index.ts';
import { formatElevation, parseElevation } from '../../../domain/units.ts';
import { PanelFrame } from './PanelFrame.tsx';

export function LevelsPanel() {
  const { t, i18n } = useTranslation();
  const model = useWorkspace((s) => s.model)!;
  const v = useWorkspace((s) => s.look.visibility);
  const { levels } = model.index;
  const { first, second } = model.axes;
  const counts = useMemo(() => model.roleCounts(), [model]);
  const axis = (key: 'axisFirst' | 'axisSecond', names: string[]) => (
    <div className="axes" role="group" aria-label={t(key === 'axisFirst' ? 'levels.axesFirst' : 'levels.axesSecond')}>
      {names.map((name) => <button key={name} type="button" className="chip" aria-pressed={v[key] === name} onClick={() => filterBy({ [key]: v[key] === name ? null : name })}><Original>{name}</Original></button>)}
    </div>
  );

  return (
    <PanelFrame panel="levels" title={t('levels.title')}>
      {levels.length > 0 && (
        <>
          <h3>{t('levels.levels')}</h3>
          <ul className="levels">
            <li><button type="button" className="level" aria-pressed={v.level === null} onClick={() => filterBy({ level: null })}>{t('levels.all')}</button></li>
            {/* Top floor first, the way a building stands. */}
            {levels.map((level, i) => ({ level, i })).reverse().map(({ level, i }) => {
              const written = parseElevation(level.label);
              return (
                <li key={i}>
                  <button type="button" className="level" aria-pressed={v.level === i} onClick={() => filterBy({ level: i })}>
                    <strong><Original>{level.label}</Original></strong>
                    {(written === null || Math.abs(written - level.elevation) > 0.02) && <span>{t('levels.inModel')} <Original>{formatElevation(level.elevation)}</Original></span>}
                  </button>
                </li>
              );
            })}
          </ul>
          {v.level !== null && <Check label={t('levels.below')} checked={v.below} onChange={(below) => filterBy({ below })} />}
          {levels.some((l) => l.source !== 'storey') && <p className="hint">{t('levels.computed')}</p>}
        </>
      )}
      {(first.length > 0 || second.length > 0) && <><h3>{t('levels.axes')}</h3>{first.length > 0 && axis('axisFirst', first)}{second.length > 0 && axis('axisSecond', second)}</>}
      <h3>{t('levels.kinds')}</h3>
      <div className="kinds">
        {ROLES.filter((role) => (counts.get(role) ?? 0) > 0).map((role) => (
          <Check
            key={role} label={t(`role.${role}`)} detail={formatCount(counts.get(role)!, i18n.language)} checked={!v.hiddenRoles.includes(role)}
            onChange={(on) => filterBy({ hiddenRoles: on ? v.hiddenRoles.filter((r) => r !== role) : [...v.hiddenRoles, role] })}
          />
        ))}
      </div>
      <p className="hint">{t('levels.kindsHint')}</p>
    </PanelFrame>
  );
}
