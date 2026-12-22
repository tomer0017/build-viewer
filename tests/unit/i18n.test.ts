import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../src/domain/errors.ts';
import { ROLES } from '../../src/domain/model-index.ts';
import { en } from '../../src/i18n/en.ts';
import { he } from '../../src/i18n/he.ts';
import { ru } from '../../src/i18n/ru.ts';

const languages = { en, he, ru } as unknown as Record<string, Record<string, string>>;
const PLURAL = /_(zero|one|two|few|many|other)$/;
const bases = (d: Record<string, string>) => new Set(Object.keys(d).map((k) => k.replace(PLURAL, '')));
const source = fs.readdirSync(path.resolve('src'), { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !f.startsWith('i18n')).map((f) => fs.readFileSync(path.resolve('src', f), 'utf8')).join('\n');

describe.each(Object.entries(languages))('%s', (code, words) => {
  it('has every text and no leftovers', () => { expect([...bases(words)].sort()).toEqual([...bases(en)].sort()); });
  it('has every plural form its grammar needs', () => {
    const needed = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
    for (const key of new Set(Object.keys(en).filter((k) => PLURAL.test(k)).map((k) => k.replace(PLURAL, '')))) for (const form of needed) expect(words, `${key}_${form}`).toHaveProperty([`${key}_${form}`]);
  });
  it('keeps the same blanks to fill in', () => {
    const blanks = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    // "One item" may leave its number out.
    const spoken = (list: string[], key: string) => (/_(one|two)$/.test(key) ? list.filter((b) => b !== 'count' && b !== 'formatted') : list);
    for (const [key, text] of Object.entries(words)) {
      const base = key.replace(PLURAL, '');
      expect(spoken(blanks(text), key), key).toEqual(spoken(blanks(languages.en[`${base}_other`] ?? languages.en[key]), key));
    }
  });
  it('has no empty text', () => { for (const [key, text] of Object.entries(words)) expect(text.trim(), key).not.toBe(''); });
});

describe('texts in the code', () => {
  const known = bases(en);
  it('every text that is asked for exists', () => {
    for (const [, key] of source.matchAll(/\bt\('([^'$]+)'/g)) expect(known, key).toContain(key);
    for (const [, one, two] of source.matchAll(/\bt\([^()'`]*\? '([\w.]+)' : '([\w.]+)'/g)) for (const key of [one, two]) expect(known, key).toContain(key);
    for (const key of [...ERROR_CODES.map((c) => `error.${c}`), ...ROLES.map((r) => `role.${r}`)]) expect(known).toContain(key);
  });
  it('every text that exists is asked for', () => {
    const built = [...source.matchAll(/\bt\(`([\w.]+)\$\{/g)].map((m) => m[1]);
    const unused = [...known].filter((key) => !source.includes(`'${key}'`) && !built.some((start) => key.startsWith(start)));
    expect(unused).toEqual([]);
  });
});
