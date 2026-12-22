import { normalize, stripControls } from './text.ts';

export interface ParsedFileName {
  /** The name without its extension, cleaned of invisible characters. */
  base: string;
  extension: string;
  /** Leading project number, such as "10417" in "10417-A-B12-R00 - Beam". */
  projectCode: string | null;
  /** The revision as written: "R00", "B", "3". */
  revision: string | null;
  /** Normalised pieces of the name that could be a mark. */
  tokens: string[];
}

const REVISION_WORD = /(?:^|[\s_\-.(])(?:revision|rev|рев|изм|גרסה|מהדורה|עדכון)[\s._-]*([0-9]{1,3}|[a-z])(?=$|[\s_\-.)])/iu;
const REVISION_SHORT = /(?:^|[\s_\-.(])(r[0-9]{1,3})(?=$|[\s_\-.)])/i;
const PROJECT_CODE = /^([0-9]{4,7})(?=$|[\s_\-.])/;

export function parseFileName(fileName: string): ParsedFileName {
  const clean = stripControls(fileName).trim();
  const dot = clean.lastIndexOf('.');
  const extension = dot > 0 ? clean.slice(dot + 1).toLowerCase() : '';
  const base = (dot > 0 ? clean.slice(0, dot) : clean).trim();

  const revision = REVISION_WORD.exec(base)?.[1] ?? REVISION_SHORT.exec(base)?.[1] ?? null;
  const projectCode = PROJECT_CODE.exec(base)?.[1] ?? null;
  const skip = new Set([revision, projectCode].filter((v) => v !== null).map(normalize));

  const tokens: string[] = [];
  const add = (piece: string) => {
    const token = normalize(piece);
    if (token.length >= 2 && /[0-9]/.test(token) && !skip.has(token) && !tokens.includes(token)) tokens.push(token);
  };
  const pieces = base.split(/[\s_\-.,()[\]]+/).filter(Boolean);
  pieces.forEach(add);
  // A mark may itself be written with a separator: "B-101" or "BR_12".
  for (let i = 0; i + 1 < pieces.length; i++) {
    if (/^[a-z]{1,4}$/i.test(pieces[i]) && /^[0-9]{1,5}[a-z]?$/i.test(pieces[i + 1])) add(pieces[i] + pieces[i + 1]);
  }

  return { base, extension, projectCode, revision: revision?.toUpperCase() ?? null, tokens };
}

/** A readable first display name. The original file name is never changed. */
export function suggestDisplayName(parsed: ParsedFileName): string {
  return parsed.base.replace(/_+/g, ' ').replace(/\s{2,}/g, ' ').trim() || parsed.base;
}
