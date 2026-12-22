import { ChevronDown, Search, X } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { goToRow } from '../../../app/actions.ts';
import { selectedRow, useWorkspace } from '../../../app/workspace-store.ts';
import { IconButton, MarkTag, Original } from '../../../components/ui.tsx';
import type { ModelData } from '../../../domain/model.ts';
import { searchModel, type SearchGroup } from '../../../domain/search.ts';
import { PanelFrame } from './PanelFrame.tsx';

const AT_FIRST = 30;

export function SearchPanel() {
  const { t } = useTranslation();
  const model = useWorkspace((s) => s.model)!;
  const query = useWorkspace((s) => s.query);
  const selected = useWorkspace(selectedRow);
  const wanted = useDeferredValue(query);
  const result = useMemo(() => searchModel(model, wanted), [model, wanted]);
  const [limit, setLimit] = useState({ query: '', count: AT_FIRST });
  const count = limit.query === wanted ? limit.count : AT_FIRST;
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => { input.current?.focus({ preventScroll: true }); }, []);

  const choose = (row: number) => {
    const { roomy, openPanel } = useWorkspace.getState();
    goToRow(row);
    // The list makes way for the piece that was just found. It is still there when search is opened again.
    if (!roomy) { input.current?.blur(); openPanel(null); }
  };
  const arrows = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = [...(list.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? items[at + 1] : at <= 0 ? input.current : items[at - 1];
    if (next) { event.preventDefault(); next.focus(); }
  };

  return (
    <PanelFrame panel="search" title={t('search.title')}>
      <form className="search-box" role="search" onKeyDown={arrows} onSubmit={(e) => { e.preventDefault(); const first = searchModel(model, query).groups[0]; if (first) choose(first.rows[0]); }}>
        <Search aria-hidden size={24} />
        <input
          ref={input} type="search" value={query} onChange={(e) => useWorkspace.setState({ query: e.target.value })} placeholder={t('search.placeholder')} aria-label={t('search.placeholder')}
          enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} dir={query ? 'auto' : undefined}
        />
        {query && <IconButton icon={X} label={t('common.clear')} onClick={() => { useWorkspace.setState({ query: '' }); input.current?.focus(); }} />}
      </form>
      <p className="hint" role="status">
        {!wanted.trim() ? t('search.hint') : result.total === 0 ? t('search.nothing') : t('search.found', { count: result.total })}
      </p>
      <ul className="results" ref={list} onKeyDown={arrows}>
        {result.groups.slice(0, count).map((group) => <Result key={`${group.kind}|${group.mark}|${group.rows[0]}`} model={model} group={group} selected={selected} onChoose={choose} />)}
      </ul>
      {result.groups.length > count && <button type="button" className="button quiet" onClick={() => setLimit({ query: wanted, count: count + 60 })}>{t('search.more')}</button>}
    </PanelFrame>
  );
}

function Result({ model, group, selected, onChoose }: { model: ModelData; group: SearchGroup; selected: number | null; onChoose: (row: number) => void }) {
  const { t } = useTranslation();
  const several = group.rows.length > 1;
  const inside = selected !== null && group.rows.includes(selected);
  const [open, setOpen] = useState(false);
  const shown = open || (several && inside);
  const row = group.rows[0];
  const describe = [model.text(row, 'name'), model.text(row, 'profile') || model.text(row, 'material')].filter(Boolean);

  return (
    <li className={inside ? 'current' : undefined}>
      <button type="button" className="result" aria-expanded={several ? shown : undefined} aria-current={!several && inside ? 'true' : undefined} onClick={() => (several ? (setOpen(!shown), !shown && onChoose(row)) : onChoose(row))} data-testid="result">
        {group.mark ? <MarkTag mark={group.mark} selected={inside} /> : null}
        <span className="result-text">
          <span className="result-name">{describe.length > 0 ? describe.map((d) => <Original key={d}>{d}</Original>) : t(`role.${model.role(row)}`)}</span>
          <span className="result-place">{several ? t('search.pieces', { count: group.rows.length }) : <Place model={model} row={row} />}</span>
        </span>
        {several && <ChevronDown aria-hidden className={shown ? 'turned' : undefined} size={22} />}
      </button>
      {several && shown && (
        <ol className="places">
          {group.rows.slice(0, 200).map((r) => (
            <li key={r}><button type="button" className="place" aria-current={r === selected ? 'true' : undefined} onClick={() => onChoose(r)}><Place model={model} row={r} /></button></li>
          ))}
        </ol>
      )}
    </li>
  );
}

/** Where a piece is. This is what tells apart pieces that carry the same mark. */
function Place({ model, row }: { model: ModelData; row: number }) {
  const { t } = useTranslation();
  const position = model.text(row, 'position');
  const top = model.text(row, 'top').trim();
  return (
    <>
      {position && <span>{t('search.axes')} <Original>{position}</Original></span>}
      {top && <span>{t('search.top')} <Original>{top}</Original></span>}
      {!position && !top && <span>{t(`role.${model.role(row)}`)}</span>}
    </>
  );
}
