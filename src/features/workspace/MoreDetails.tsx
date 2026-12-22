import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Original } from '../../components/ui.tsx';
import type { DetailGroup } from '../../viewer3d/details.ts';
import { readDetails } from '../../viewer3d/details.ts';
import { currentEngine } from '../../viewer3d/session.ts';

/** The original data, untranslated: property names here are the ones in the file. */
export function MoreDetails({ id, guid }: { id: number; guid: string }) {
  const { t } = useTranslation();
  const [result, setResult] = useState<{ id: number; groups: DetailGroup[] } | null>(null);
  useEffect(() => {
    let gone = false;
    const model = currentEngine()?.raw;
    if (!model) return;
    void readDetails(model, id).catch(() => []).then((groups) => { if (!gone) setResult({ id, groups }); });
    return () => { gone = true; };
  }, [id]);
  if (result?.id !== id) return <p className="hint" role="status">{t('common.loading')}</p>;
  return (
    <div className="details" data-testid="details">
      {result.groups.map((group, i) => (
        <section key={i}>
          <h4><Original>{group.title}</Original></h4>
          <dl className="facts small">{group.rows.map((r, k) => <div key={k}><dt><Original>{r.name}</Original></dt><dd><Original>{r.value}</Original></dd></div>)}</dl>
        </section>
      ))}
      <dl className="facts small"><div><dt>GlobalId</dt><dd className="breakable"><Original>{guid}</Original></dd></div></dl>
    </div>
  );
}
