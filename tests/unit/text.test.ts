import { describe, expect, it } from 'vitest';
import { parseFileName, suggestDisplayName } from '../../src/domain/filenames.ts';
import { measure } from '../../src/domain/measure.ts';
import { parsePosition } from '../../src/domain/position.ts';
import { isGeneratedId, meaningful, naturalCompare, normalize, queryWords } from '../../src/domain/text.ts';
import { formatElevation, formatLength, formatMeasured, formatWeight, parseElevation, unitsFromIfc } from '../../src/domain/units.ts';

describe('comparing marks', () => {
  it.each(['B/12', 'b 12', 'B-12', ' B_12 ', 'В12' /* Cyrillic В */, '\u200fB12\u200e', 'B–12'])('%j is B12', (typed) => expect(normalize(typed)).toBe('b12'));
  it('keeps different marks different', () => { expect(normalize('B12')).not.toBe(normalize('B21')); expect(normalize('B1')).not.toBe(normalize('B12')); });
  it('reads every kind of multiplication sign in a profile', () => expect(['PL10*160', 'PL10x160', 'PL10×160', 'pl 10 х 160'].map(normalize)).toEqual(Array(4).fill('pl10x160')));
  it('keeps Hebrew and digits', () => expect(normalize('קורה 12')).toBe('קורה12'));
  it('splits a query into words', () => expect(queryWords('  HEA 200  D-C ')).toEqual(['hea', '200', 'dc']));
  it('sorts B2 before B10', () => expect(['B10', 'B2', 'A3'].sort(naturalCompare)).toEqual(['A3', 'B2', 'B10']));
});

describe('values nobody filled in', () => {
  it.each(['Undefined', 'NOTDEFINED', '', ' ', '-', null, undefined, 'N/A'])('%j is missing', (v) => expect(meaningful(v)).toBeNull());
  it('keeps zero and real text', () => { expect(meaningful(0)).toBe('0'); expect(meaningful(' BEAM ')).toBe('BEAM'); });
  it('knows a generated id from a mark', () => {
    expect(isGeneratedId('ID0f5e6a90-1111-2222-3333-444455556666')).toBe(true);
    expect(isGeneratedId('2O2Fr$t4X7Zf8NOew3FNrX')).toBe(true);
    expect(isGeneratedId('B12')).toBe(false);
  });
});

describe('file names', () => {
  it('finds project, revision and mark', () => {
    expect(parseFileName('10417-S-B12-R01 - Beam.pdf')).toMatchObject({ base: '10417-S-B12-R01 - Beam', extension: 'pdf', projectCode: '10417', revision: 'R01', tokens: ['b12'] });
  });
  it.each([['K3 rev B.dwg', 'B'], ['K3_מהדורה 4.pdf', '4'], ['K3 (Рев 2).pdf', '2'], ['K3-r2.pdf', 'R2'], ['K3.pdf', null]])('%s has revision %s', (name, revision) => expect(parseFileName(name).revision).toBe(revision));
  it('joins a mark that was written in two pieces', () => expect(parseFileName('Column K 305.pdf').tokens).toContain('k305'));
  it('does not take the revision or the project number for a mark', () => expect(parseFileName('10417_R02.pdf').tokens).toEqual([]));
  it('removes invisible direction marks', () => expect(parseFileName('\u202aK3\u202c.pdf').base).toBe('K3'));
  it('suggests a readable name', () => expect(suggestDisplayName(parseFileName('10417_Main__hall.ifc'))).toBe('10417 Main hall'));
});

describe('grid positions', () => {
  it('reads both sides', () => { expect(parsePosition('2-3/D-C')).toEqual({ first: ['2', '3'], second: ['D', 'C'] }); expect(parsePosition('<1/A')).toEqual({ first: ['1'], second: ['A'] }); });
  it.each(['', 'B12', '1/2/3', '/A'])('%j is not a position', (code) => expect(parsePosition(code)).toBeNull());
});

describe('units', () => {
  it('shows values in the unit of the model', () => {
    expect(formatLength(5970, 'mm')).toBe('5,970 mm');
    expect(formatLength(19.68, 'ft')).toBe('19.68 ft');
    expect(formatMeasured(5.97, 'mm')).toBe('5,970 mm');
    expect(formatWeight(126.64, 'kg')).toBe('126.6 kg');
  });
  it('writes elevations like a drawing', () => { expect(formatElevation(3.98)).toBe('+3.980'); expect(formatElevation(-0.15)).toBe('−0.150'); expect(formatElevation(0)).toBe('±0.000'); });
  it('reads elevations back', () => { expect(parseElevation(' +3,98 ')).toBe(3.98); expect(parseElevation('−0.150')).toBe(-0.15); expect(parseElevation('Level 2')).toBeNull(); });
  it('understands the units of the file', () => {
    expect(unitsFromIfc([{ type: '.LENGTHUNIT.', prefix: '.MILLI.', name: 'METRE' }, { type: 'MASSUNIT', prefix: 'KILO', name: 'GRAM' }], [])).toEqual({ length: 'mm', mass: 'kg' });
    expect(unitsFromIfc([{ type: 'LENGTHUNIT', prefix: null, name: 'METRE' }], [])).toMatchObject({ length: 'm' });
    expect(unitsFromIfc([], [{ type: 'LENGTHUNIT', name: 'FOOT' }])).toMatchObject({ length: 'ft' });
  });
  it('measures in space', () => expect(measure([0, 0, 0], [3, 12, 4])).toEqual({ distance: 13, horizontal: 5, vertical: 12 }));
});
