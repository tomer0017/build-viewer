import { Blend, ChevronDown, ChevronLeft, ChevronRight, EyeOff, Focus, Link2, SquareDashed, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { answerLink, focusSelected, hideSelected, stepTwin, toggleGhost, toggleIsolated } from '../../app/actions.ts';
import { selectedRow, useWorkspace } from '../../app/workspace-store.ts';
import { Button, IconButton, MarkTag, Original, Segmented, ToolButton } from '../../components/ui.tsx';
import { sheetsForMark, type SheetLink } from '../../domain/links.ts';
import type { ModelData } from '../../domain/model.ts';
import { assemblyOf, targetRow, twinsOf, type Scope } from '../../domain/selection.ts';
import { formatLength, formatWeight } from '../../domain/units.ts';
import type { DocumentRecord } from '../../storage/types.ts';
import { MoreDetails } from './MoreDetails.tsx';
import { SheetRow } from './SheetRow.tsx';

type Fact = [label: string, value: string];

/** What the plan says about one piece. A value that isn't in the file is never made up. */
function factsOf(model: ModelData, row: number, t: (key: string) => string): Fact[] {
  const { units } = model.index;
  const length = (column: 'length' | 'width' | 'height'): string => { const v = model.num(row, column); return v > 0 ? formatLength(v, units.length) : ''; };
  const weight = model.num(row, 'weight');
  const facts: Fact[] = [
    [t('field.name'), model.text(row, 'name')],
    [t('field.profile'), model.text(row, 'profile')],
    [t('field.material'), model.text(row, 'material')],
    [t('field.grade'), model.text(row, 'grade')],
    [t('field.length'), length('length')],
    [t('field.width'), length('width')],
    [t('field.height'), length('height')],
    [t('field.weight'), weight > 0 ? formatWeight(weight, units.mass) : ''],
    [t('field.position'), model.text(row, 'position')],
    [t('field.top'), model.text(row, 'top').trim()],
    [t('field.bottom'), model.text(row, 'bottom').trim()],
    [t('field.phase'), model.text(row, 'phase')],
  ];
  // The grade is usually part of the material already ("Steel/S235"): once is enough.
  return facts.filter(([, value], i) => value !== '' && !(i === 3 && facts[2][1].includes(value)));
}

export function InfoCard({ modelDocument, links, openSheet, onOpenSheet, onLink }: {
  modelDocument: DocumentRecord;
  links: SheetLink[];
  /** The drawing on screen beside the model, if any. */
  openSheet: DocumentRecord | null;
  onOpenSheet: (sheet: DocumentRecord) => void;
  onLink: (mark: string) => void;
}) {
  const { t } = useTranslation();
  const { model, picked, scope, look, beside } = useWorkspace();
  const { pick, setScope } = useWorkspace.getState();
  const [more, setMore] = useState(false);
  /** The mark whose other drawings are unfolded. Another piece starts folded again. */
  const [unfolded, setUnfolded] = useState('');
  const row = selectedRow({ model, picked, scope });

  const view = useMemo(() => {
    if (!model || row === null || picked === null) return null;
    const assembly = assemblyOf(model, picked);
    const part = targetRow(model, picked, 'part');
    return {
      assembly, assemblyMark: assembly === null ? '' : model.text(assembly, 'asmMark'), partMark: model.isAssembly(part) ? '' : model.text(part, 'partMark'),
      facts: factsOf(model, row, t), twins: twinsOf(model, row), role: model.role(row),
    };
  }, [model, picked, row, t]);
  if (!model || !view || row === null) return null;

  const { assembly, assemblyMark, partMark, facts, twins } = view;
  const at = twins.indexOf(row);
  const ownMark = scope === 'assembly' || !partMark ? assemblyMark : partMark;
  const sheets = [...sheetsForMark(links, assemblyMark), ...(partMark ? sheetsForMark(links, partMark) : [])];
  const isolated = look.visibility.isolated !== null;
  const [best, ...others] = sheets;
  const otherSheets = ownMark !== '' && unfolded === ownMark;
  const sheetRow = (l: SheetLink) => <SheetRow key={`${l.sheet.id}|${l.mark}`} link={l} onOpen={onOpenSheet} open={openSheet?.id === l.sheet.id} />;
  const canLinkOpen = openSheet !== null && !sheets.some((l) => l.sheet.id === openSheet.id);

  return (
    <aside className="info" data-covers={beside ? 'side' : 'bottom'} aria-label={t('info.title')} data-testid="info">
      <div className="info-columns">
        <div className="info-main">
          <div className="info-head">
            <dl className="plates">
              <div><dt>{t('info.assemblyMark')}</dt><dd>{assemblyMark ? <MarkTag mark={assemblyMark} size="large" selected={scope === 'assembly' || !partMark} /> : <span className="missing">{t('info.missing')}</span>}</dd></div>
              <div><dt>{t('info.partMark')}</dt><dd>{partMark ? <MarkTag mark={partMark} size="large" selected={scope === 'part'} /> : <span className="missing">{t('info.missing')}</span>}</dd></div>
            </dl>
            <IconButton icon={X} label={t('info.close')} onClick={() => pick(null)} />
          </div>

          {assembly !== null && (
            <Segmented<Scope>
              label={t('info.scope')} value={scope} onChange={setScope} className="full"
              options={[{ value: 'assembly', text: t('info.wholeAssembly') }, { value: 'part', text: t('info.onePart') }]}
            />
          )}

          {twins.length > 1 && (
            <nav className="twins" aria-label={t('info.sameMark')}>
              <IconButton icon={ChevronLeft} directional label={t('info.previousTwin')} onClick={() => stepTwin(-1)} />
              <span>{t('info.twin', { at: at + 1, total: twins.length })}</span>
              <IconButton icon={ChevronRight} directional label={t('info.nextTwin')} onClick={() => stepTwin(1)} />
            </nav>
          )}

          <div className="info-actions" role="group" aria-label={t('info.actions')}>
            <ToolButton icon={Focus} label={t('action.focus')} onClick={focusSelected} />
            <ToolButton icon={SquareDashed} label={t(isolated ? 'action.unisolate' : 'action.isolate')} active={isolated} onClick={toggleIsolated} />
            <ToolButton icon={Blend} label={t('action.ghost')} active={look.ghost} onClick={toggleGhost} />
            <ToolButton icon={EyeOff} label={t('action.hide')} onClick={hideSelected} />
          </div>

          <section className="info-sheets" aria-label={t('sheets.title')}>
            {best && sheetRow(best)}
            {best && ownMark && <Button look="quiet" icon={ChevronDown} className={otherSheets ? 'open' : ''} aria-expanded={otherSheets} onClick={() => setUnfolded(otherSheets ? '' : ownMark)}>{others.length > 0 ? t('sheets.others', { count: others.length }) : t('sheets.another')}</Button>}
            {otherSheets && others.slice(0, 5).map(sheetRow)}
            {ownMark && canLinkOpen && <Button icon={Link2} onClick={() => void answerLink(openSheet.id, modelDocument.id, ownMark, 'confirmed')}>{t('sheets.linkOpen', { name: openSheet.displayName })}</Button>}
            {ownMark && !canLinkOpen && (!best || otherSheets) && <Button look="quiet" icon={Link2} onClick={() => onLink(ownMark)}>{t(best ? 'sheets.linkAnother' : 'sheets.link')}</Button>}
          </section>
        </div>

        <div className="info-facts">
          <dl className="facts">
            {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd><Original>{value}</Original></dd></div>)}
          </dl>
          {model.has(row, 'fromMainPart') && <p className="hint">{t('info.fromMainPart')}</p>}
          {model.has(row, 'measuredElevation') && <p className="hint">{t('info.measuredElevation')}</p>}

          <Button look="quiet" icon={ChevronDown} className={more ? 'open' : ''} aria-expanded={more} onClick={() => setMore(!more)}>{t(more ? 'info.less' : 'info.more')}</Button>
          {more && <MoreDetails id={model.index.id[row]} guid={model.index.guids[row]} />}
        </div>
      </div>
    </aside>
  );
}
