import { Ellipsis, RotateCw, Star, X } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDate } from '../../app/format.ts';
import { useLibrary, type Job } from '../../app/library-store.ts';
import { viewPath } from '../../app/router.ts';
import { Button, IconButton, Link, Original, Progress } from '../../components/ui.tsx';
import type { DocumentRecord } from '../../storage/types.ts';
import { KIND_ICON, Thumbnail } from './Thumbnail.tsx';

/** Laid out like a drawing sheet: what it is along the top, the picture, and a title block below it. */
export const DocumentCard = memo(function DocumentCard({ document, onMenu }: { document: DocumentRecord; onMenu: (document: DocumentRecord) => void }) {
  const { t, i18n } = useTranslation();
  const job = useLibrary((s): Job | undefined => s.jobs[document.id]);
  const { update, cancel, retry } = useLibrary.getState();
  const failed = document.status === 'failed';
  const Kind = KIND_ICON[document.kind];

  return (
    <article className={`card${failed ? ' failed' : ''}`} data-testid="card">
      <div className="card-head">
        <p className="card-kind"><Kind aria-hidden size={20} /><span>{t(`kind.${document.kind}`)} <bdi className="format">{document.format.toUpperCase()}</bdi></span></p>
        <IconButton
          icon={Star} className={document.favorite ? 'favorite on' : 'favorite'} aria-pressed={document.favorite}
          label={t(document.favorite ? 'card.unfavorite' : 'card.favorite', { name: document.displayName })}
          onClick={() => void update(document.id, { favorite: !document.favorite })}
        />
        <IconButton icon={Ellipsis} label={t('card.more', { name: document.displayName })} onClick={() => onMenu(document)} />
      </div>

      <Link to={viewPath(document.id)} className="card-open">
        <Thumbnail document={document} />
        <h3 className="card-name"><Original>{document.displayName}</Original></h3>
      </Link>

      {document.status === 'pending' && (
        <div className="card-work" aria-live="polite">
          <span>{t(`job.${job?.stage ?? 'waiting'}`)}</span>
          <Progress value={job?.progress ?? 0} label={t('job.progress', { name: document.displayName })} />
          <Button look="quiet" icon={X} onClick={() => cancel(document.id)}>{t('common.cancel')}</Button>
        </div>
      )}
      {failed && (
        <div className="card-work problem" role="alert">
          <span>{t(`error.${document.error ?? 'unknown'}`)}</span>
          <Button look="quiet" icon={RotateCw} onClick={() => void retry(document.id)}>{t('common.retry')}</Button>
        </div>
      )}

      <dl className="title-block">
        {document.revision && <div><dt>{t('card.revision')}</dt><dd><Original>{document.revision}</Original></dd></div>}
        <div className="grow"><dt>{t('card.opened')}</dt><dd>{document.openedAt ? formatDate(document.openedAt, i18n.language) : t('card.neverOpened')}</dd></div>
      </dl>
    </article>
  );
});
