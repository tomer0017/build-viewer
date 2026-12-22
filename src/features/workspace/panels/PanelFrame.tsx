import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useWorkspace, type Panel } from '../../../app/workspace-store.ts';
import { IconButton } from '../../../components/ui.tsx';

/** One panel at a time: beside the model when there is room, over its lower half when there isn't. */
export function PanelFrame({ panel, title, children }: { panel: Panel; title: string; children: ReactNode }) {
  const { t } = useTranslation();
  const beside = useWorkspace((s) => s.beside);
  const openPanel = useWorkspace((s) => s.openPanel);
  return (
    <section
      className={`panel ${panel}`} data-covers={beside ? 'side' : 'bottom'} aria-label={title} data-testid={`panel-${panel}`}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); openPanel(null); } }}
    >
      <header className="panel-head"><h2>{title}</h2><IconButton icon={X} label={t('common.close')} onClick={() => openPanel(null)} /></header>
      <div className="panel-body">{children}</div>
    </section>
  );
}
