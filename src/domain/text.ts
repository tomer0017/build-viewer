/**
 * Text normalisation for search and matching.
 *
 * Marks are typed on site in many ways: "B/12", "b 12", "B-12". Russian
 * keyboards also produce letters that look Latin but are not ("Т100" with a
 * Cyrillic Т). Everything that is compared goes through `normalize`, on both
 * sides, so none of that matters. The original text is always kept for display.
 */

/** Cyrillic letters that are drawn like a Latin letter (lower case). */
const LOOKALIKES: Record<string, string> = {
  а: 'a', в: 'b', е: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', і: 'i', ј: 'j', ѕ: 's',
};

/** Marks that control text direction; invisible, and common in copied file names. */
const BIDI_CONTROLS = /[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const COMBINING = /\p{M}+/gu;
const IGNORED = /[\s\-_/\\.,;:'"`´׳״()[\]{}+#|]|\p{Pd}/gu;
const TIMES = /[*×✕✖]/g;
const CYRILLIC = /[авекмнорстухіјѕ]/g;

export function stripControls(text: string): string {
  return text.replace(BIDI_CONTROLS, '');
}

export function normalize(text: string): string {
  return stripControls(text)
    .normalize('NFKD')
    .replace(COMBINING, '')
    .toLowerCase()
    .replace(TIMES, 'x')
    .replace(IGNORED, '')
    .replace(CYRILLIC, (c) => LOOKALIKES[c] ?? c);
}

/** Words of a query: used when the query as a whole matches nothing. */
export function queryWords(query: string): string[] {
  return stripControls(query)
    .split(/\s+/)
    .map(normalize)
    .filter((w) => w.length > 0);
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** B2 before B10, whatever the interface language. */
export function naturalCompare(a: string, b: string): number {
  return collator.compare(a, b);
}

const GUID_LIKE = /^(id)?\{?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}?$/i;
const IFC_GUID = /^[0-3][0-9A-Za-z_$]{21}$/;

/** A generated identifier: real, but meaningless to someone holding a drawing. */
export function isGeneratedId(text: string): boolean {
  return GUID_LIKE.test(text) || (IFC_GUID.test(text) && /[_$]|[a-z].*[A-Z]|[A-Z].*[a-z]/.test(text));
}

const EMPTY_WORDS = new Set(['', 'undefined', 'notdefined', 'not defined', 'none', 'null', 'n/a', 'unknown', '-', '$', 'unnamed', '<undefined>', '<unnamed>']);

/** Exporters write "Undefined" for "nobody filled this in". Treat it as missing. */
export function meaningful(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = stripControls(String(value)).trim();
  return EMPTY_WORDS.has(text.toLowerCase()) ? null : text;
}
