import { Box, DraftingCompass, FileText, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DocumentKind } from '../../import/sniff.ts';
import { thumbnail } from '../../storage/library.ts';
import type { DocumentRecord } from '../../storage/types.ts';

export const KIND_ICON: Record<DocumentKind, LucideIcon> = { ifc: Box, pdf: FileText, dwg: DraftingCompass };

/** The plan's own picture. Without one, an icon that says what it is: never a stock image. */
export function Thumbnail({ document }: { document: DocumentRecord }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!document.hasThumbnail) return;
    let address: string | null = null;
    let gone = false;
    void thumbnail(document.id).then((blob) => {
      if (!blob || gone) return;
      address = URL.createObjectURL(blob);
      setUrl(address);
    }).catch(() => undefined);
    return () => { gone = true; if (address) URL.revokeObjectURL(address); setUrl(null); };
  }, [document.id, document.hasThumbnail]);
  const Icon = KIND_ICON[document.kind];
  return url ? <img className={`picture ${document.kind}`} src={url} alt="" draggable={false} /> : <span className="picture empty"><Icon aria-hidden size={52} strokeWidth={1.25} /></span>;
}
