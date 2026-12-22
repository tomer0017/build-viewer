import { beforeAll, describe, expect, it } from 'vitest';
import { linkSheets, companionOf, newerRevision, sheetsForMark } from '../../src/domain/links.ts';
import type { ModelData } from '../../src/domain/model.ts';
import { neighbours, orderedDocuments, placeFiles } from '../../src/domain/projects.ts';
import { searchModel } from '../../src/domain/search.ts';
import { assemblyOf, targetRow, twinsOf } from '../../src/domain/selection.ts';
import { SHOW_ALL, visibleRows, isFiltered } from '../../src/domain/visibility.ts';
import { parseFileName } from '../../src/domain/filenames.ts';
import type { DocumentRecord, LinkRecord, ProjectRecord } from '../../src/storage/types.ts';
import { sampleModel } from './sample.ts';

let model: ModelData;
let ifc4: ModelData;
beforeAll(async () => { [model, ifc4] = await Promise.all([sampleModel(), sampleModel({ schema: 'IFC4', siteGrids: true, partMarks: false })]); });
const only = (m: ModelData, mark: string) => m.marks.assembly.get(mark)!;

describe('reading a Tekla-style model', () => {
  it('counts every shape and every assembly', () => {
    // 12 columns, 16 + 18 beams, 4 braces, 5 gratings, 6 railings.
    expect([...Array(model.count).keys()].filter((r) => model.isAssembly(r))).toHaveLength(61);
    expect(Object.fromEntries(model.roleCounts())).toMatchObject({ column: 12, beam: 34, brace: 4, fastener: 184, grating: 5, railing: 36 });
    expect([...ifc4.roleCounts()]).toEqual([...model.roleCounts()]);
  });
  it('keeps the values as written', () => {
    const [row] = only(model, 'b12');
    expect(['name', 'profile', 'material', 'position', 'top', 'bottom', 'phase'].map((c) => model.text(row, c as 'name'))).toEqual(['BEAM', 'IPE200', 'STEEL/S355JR', '2-3/B', '+8.005', '+7.795', '1']);
    expect(model.num(row, 'length')).toBe(5730);
    expect(model.num(row, 'weight')).toBeCloseTo(132.5);
  });
  it('says when an assembly borrows values from its main part', () => { const [row] = only(model, 'b12'); expect(model.has(row, 'fromMainPart')).toBe(true); });
  it('finds part marks in Tag when there is no property for them', () => expect(ifc4.marks.part.get('b121')).toHaveLength(1));
  it('names levels by the steel, or by the site height on the grids', () => {
    expect(model.index.levels.map((l) => [l.label, l.elevation])).toEqual([['+4.000', 4], ['+8.000', 8]]);
    expect(ifc4.index.levels.map((l) => [l.label, l.elevation])).toEqual([['+124.000', 4], ['+128.000', 8]]);
  });
  it('knows the axes from positions', () => expect(model.axes).toEqual({ first: ['1', '2', '3', '4'], second: ['A', 'B', 'C'] }));
  it('knows units, project and program', () => { expect(model.index).toMatchObject({ schema: 'IFC2X3', units: { length: 'mm', mass: 'kg' }, projectName: '10417 Sample platform' }); expect(ifc4.index.schema).toBe('IFC4'); });
});

describe('search', () => {
  const marks = (query: string) => searchModel(model, query).groups.map((g) => g.mark);
  it('puts the exact mark first', () => { expect(marks('b1')[0]).toBe('B1'); expect(marks('B12')[0]).toBe('B12'); });
  it.each(['b12', 'B-12', 'b 12', 'В12', '12'])('%j finds B12', (query) => expect(marks(query)[0]).toBe('B12'));
  it('finds by part of a mark, profile, material, position and name', () => {
    expect(marks('K')).toEqual(expect.arrayContaining(['K1', 'K2', 'K3']));
    expect(marks('IPE200')).toEqual(expect.arrayContaining(['B10', 'B11', 'B12']));
    expect(searchModel(model, 'S355').total).toBeGreaterThan(50);
    expect(marks('2-3/B')).toContain('B12');
    expect(marks('column')).toEqual(['K1', 'K2', 'K3']);
    expect(marks('ipe200 2-3/B')).toContain('B12');
  });
  it('keeps pieces with the same mark apart, in walking order', () => {
    const [group] = searchModel(model, 'K2').groups;
    expect(group.rows).toHaveLength(4);
    expect(new Set(group.rows.map((r) => model.index.id[r])).size).toBe(4);
    expect(group.rows.map((r) => model.text(r, 'position'))).toEqual(['2/A', '2/C', '3/A', '3/C']);
  });
  it('finds a GlobalId', () => { const [row] = only(model, 'b12'); expect(searchModel(model, model.index.guids[row]).groups[0].rows).toEqual([row]); });
  it('finds nothing for nonsense, and nothing for nothing', () => { expect(searchModel(model, 'zzz999').total).toBe(0); expect(searchModel(model, ' - ').total).toBe(0); });
});

describe('choosing', () => {
  it('goes from a bolt to its assembly, and to the main part', () => {
    const [assembly] = only(model, 'b12');
    const bolt = model.partsOf(assembly).find((r) => model.role(r) === 'fastener')!;
    expect(assemblyOf(model, bolt)).toBe(assembly);
    expect(targetRow(model, bolt, 'assembly')).toBe(assembly);
    expect(targetRow(model, bolt, 'part')).toBe(bolt);
    expect(model.text(targetRow(model, assembly, 'part'), 'partMark')).toBe('B12-1');
  });
  it('lists the pieces with the same mark', () => { expect(twinsOf(model, only(model, 'k3')[0])).toHaveLength(4); expect(twinsOf(model, only(model, 'b12')[0])).toHaveLength(1); });
});

describe('what is shown', () => {
  const count = (change: Partial<typeof SHOW_ALL>) => visibleRows(model, { ...SHOW_ALL, ...change }).reduce((n, v) => n + v, 0);
  const all = () => count({});
  it('shows everything at first', () => { expect(all()).toBe(356); expect(isFiltered(SHOW_ALL)).toBe(false); });
  it('hides and isolates', () => {
    const ids = model.ids(model.shapesOf(only(model, 'b12')[0]));
    expect(ids).toHaveLength(8);
    expect(count({ hidden: ids })).toBe(all() - 8);
    expect(count({ isolated: ids })).toBe(8);
  });
  it('leaves out only small fasteners in the quick view: anchors and steel stay', () => { expect(count({ quick: true })).toBe(all() - 136); });
  it('filters by level, with or without what is under it', () => {
    const upper = visibleRows(model, { ...SHOW_ALL, level: 1 });
    const beamAt = (mark: string) => upper[model.shapesOf(only(model, mark)[0])[0]];
    expect([beamAt('b2'), beamAt('b11'), beamAt('b1'), beamAt('b10')]).toEqual([1, 1, 0, 0]);
    expect(count({ level: 1, below: true })).toBe(all());
  });
  it('filters by axis and by kind', () => { expect(count({ axisFirst: '1', axisSecond: 'A' })).toBeGreaterThan(0); expect(count({ axisFirst: '1', axisSecond: 'A' })).toBeLessThan(count({ axisFirst: '1' })); expect(count({ hiddenRoles: ['railing'] })).toBe(all() - 36); });
});

let serial = 0;
const doc = (fileName: string, change: Partial<DocumentRecord> = {}): DocumentRecord => {
  const parsed = parseFileName(fileName);
  return {
    id: `d${++serial}`, projectId: 'p', kind: parsed.extension === 'dwg' ? 'dwg' : parsed.extension === 'ifc' ? 'ifc' : 'pdf', format: 'pdf', fileName, displayName: parsed.base, revision: parsed.revision, tokens: parsed.tokens, size: 1, hash: fileName,
    importedAt: serial, openedAt: null, favorite: false, status: 'ready', error: null, attempts: 0, hasThumbnail: false, pages: 1, elements: null, application: null, companionId: null, ...change,
  };
};

describe('drawings and steel', () => {
  const link = (sheet: DocumentRecord, mark: string, state: LinkRecord['state']): LinkRecord => ({ id: `${sheet.id}${mark}`, sheetId: sheet.id, modelId: 'm', mark, state, createdAt: 0 });
  it('suggests a drawing by its name, and says it is only a suggestion', () => {
    const sheet = doc('10417-S-B12-R01 - Beam.pdf');
    expect(linkSheets(model, 'm', [sheet], [], true)).toEqual([{ sheet, mark: 'B12', state: 'likely' }]);
    expect(linkSheets(model, 'm', [sheet], [], false)[0].state).toBe('possible');
  });
  it('does not choose between two marks in one name', () => expect(linkSheets(model, 'm', [doc('B12-B11.pdf')], [], true).map((l) => l.state)).toEqual(['possible', 'possible']));
  it('finds nothing where the name says nothing', () => expect(linkSheets(model, 'm', [doc('General notes.pdf'), doc('Z99.pdf')], [], true)).toEqual([]));
  it('lets a person confirm, correct and reject', () => {
    const sheet = doc('S-B12.pdf');
    expect(linkSheets(model, 'm', [sheet], [link(sheet, 'B12', 'confirmed')], true)).toEqual([{ sheet, mark: 'B12', state: 'confirmed' }]);
    expect(linkSheets(model, 'm', [sheet], [link(sheet, 'K3', 'confirmed')], true)).toEqual([{ sheet, mark: 'K3', state: 'confirmed' }]);
    expect(linkSheets(model, 'm', [sheet], [link(sheet, 'B12', 'rejected')], true)).toEqual([]);
  });
  it('offers the newest revision first, and warns about an old one', () => {
    const [old, current, dwg] = [doc('S-B12-R00.pdf'), doc('S-B12-R01.pdf'), doc('S-B12-R02.dwg')];
    const links = linkSheets(model, 'm', [old, dwg, current], [], true);
    expect(sheetsForMark(links, 'b 12').map((l) => l.sheet)).toEqual([current, old, dwg]);
    expect(newerRevision(old, [old, current, dwg])).toBe(current);
    expect(newerRevision(current, [old, current, dwg])).toBeNull();
    expect(newerRevision(old, [{ ...current, projectId: 'other' }])).toBeNull();
  });
  it('shows a PDF in place of a DWG: the chosen one, or the one with the same name', () => {
    const [dwg, same, other] = [doc('S-D1.dwg'), doc('S-D1.pdf'), doc('Brace.pdf')];
    expect(companionOf(dwg, [dwg, other])).toBeNull();
    expect(companionOf(dwg, [dwg, other, same])).toEqual({ sheet: same, chosen: false });
    expect(companionOf({ ...dwg, companionId: other.id }, [dwg, other, same])).toEqual({ sheet: other, chosen: true });
  });
});

describe('projects', () => {
  const project: ProjectRecord = { id: 'p', name: '10417', code: '10417', createdAt: 0, order: [] };
  it('puts models first, then drawings by name, unless a person chose an order', () => {
    const [b10, b2, ifc] = [doc('B10.pdf'), doc('B2.pdf'), doc('Hall.ifc')];
    expect(orderedDocuments([b10, b2, ifc], project)).toEqual([ifc, b2, b10]);
    expect(orderedDocuments([b10, b2, ifc], { ...project, order: [b10.id] })).toEqual([b10, ifc, b2]);
    expect(neighbours([ifc, b2, b10], b2.id)).toEqual({ previous: ifc, next: b10, position: 2, total: 3 });
    expect(neighbours([ifc], ifc.id)).toEqual({ previous: null, next: null, position: 1, total: 1 });
  });
  it('keeps a model and its drawings together', () => {
    const file = (name: string) => { const p = parseFileName(name); return { code: p.projectCode, isModel: p.extension === 'ifc', displayName: p.base }; };
    expect(placeFiles([file('10417 Hall.ifc'), file('10417-B12.pdf'), file('B13.pdf')], [], null).map((p) => p.create?.name)).toEqual(['10417', '10417', '10417']);
    expect(placeFiles([file('10417-B12.pdf')], [project], null)).toEqual([{ projectId: 'p', create: null }]);
    expect(placeFiles([file('Hall.ifc'), file('B12.pdf')], [], null).map((p) => p.create?.name)).toEqual(['Hall', 'Hall']);
    expect(placeFiles([file('B12.pdf')], [], null)).toEqual([{ projectId: null, create: null }]);
    expect(placeFiles([file('20999-B12.pdf')], [project], 'p')).toEqual([{ projectId: 'p', create: null }]);
  });
});
