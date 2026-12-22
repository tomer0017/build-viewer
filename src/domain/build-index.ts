import { computeLevels, type LevelInput } from './levels.ts';
import { FLAG, INDEX_VERSION, NUMBER_COLUMNS, ROLES, TEXT_COLUMNS, type NumberColumn, type Role, type StoredIndex, type TextColumn } from './model-index.ts';
import { isGeneratedId, meaningful } from './text.ts';
import { formatElevation, parseElevation, unitsFromIfc, METRES_PER, type ModelUnits } from './units.ts';

export type Attributes = Record<string, { value: unknown; type?: string } | undefined>;
export type Relations = Record<string, number[] | undefined>;

/** What the index needs from a converted model. Kept narrow so it can be tested without a real one. */
export interface ModelSource {
  schema: string;
  application: string;
  categories: Record<string, number[]>;
  /** Items that have a shape. */
  physical: Map<number, { data: Attributes; category: string; guid?: string }>;
  relations: Map<number, { data: Relations }>;
  /** Attributes of items without a shape: assemblies, types, materials, property sets. */
  attributes(ids: number[]): Map<number, Attributes & { guid?: string }>;
  /** minX, minY, minZ, maxX, maxY, maxZ in metres. */
  boxes: Map<number, number[]>;
  /** Named grids with their height in 3D space. */
  grids: { name: string; y: number }[];
  /** The converter moves a model close to zero. Adding this to a height in 3D space gives the height in the file. */
  heightShift: number;
}

interface PropertySet { name: string; props: Map<string, { name: string; value: unknown; type?: string }> }

const FASTENER = /^IFC(MECHANICALFASTENER|FASTENER)$/;
/** Longer than this, a "fastener" is an anchor rod or tie that matters structurally. */
const SMALL_FASTENER_MM = 260;

const CLASS_ROLE: [RegExp, Role][] = [
  [FASTENER, 'fastener'],
  [/^IFCBEAM/, 'beam'],
  [/^IFCCOLUMN/, 'column'],
  [/^IFCMEMBER/, 'brace'],
  [/^IFCPLATE/, 'plate'],
  [/^IFCDISCRETEACCESSORY/, 'fitting'],
  [/^IFCRAILING/, 'railing'],
  [/^IFC(STAIR|RAMP)/, 'stair'],
  [/^IFC(SLAB|ROOF|COVERING)/, 'slab'],
  [/^IFC(WALL|CURTAINWALL)/, 'wall'],
  [/^IFC(FOOTING|PILE)/, 'footing'],
];

/** What people call things wins over the class the exporter picked. English, Italian, Hebrew, Russian. */
const NAME_ROLE: [RegExp, Role][] = [
  [/\b(nut|washer|bolt|screw|stud)s?\b|\bdad[oi]\b|rondell|bullon|\bvit[ei]\b|\bvsei\b|אום|דיסקית|בורג|ברגים|гайк|шайб|болт/i, 'fastener'],
  [/grating|griglia|grigliat|keller|סבכ|решет|решёт/i, 'grating'],
  [/handrail|railing|guard ?rail|parapett|corriman|balaustr|מעקה|перил|огражден/i, 'railing'],
  [/stair|ladder|\btread|gradin|\bscala\b|scalin|מדרג|סולם|лестниц|ступен/i, 'stair'],
  [/brac(e|ing)|controvent|אלכסון|חיזוק אופקי|раскос|связь/i, 'brace'],
];
const PLATE_NAME = /plate|piatt|piastr|lamiera|flangia|פלט|פלח|\bפח\b|пластин|лист/i;
const MEMBER_NAME = /beam|column|girder|purlin|post|member|trave|colonna|montante|arcarecc|קורה|קורות|עמוד|балка|колонн|стойк|прогон/i;

/** Below this a rolled section is a cleat or packer, not something a person would call a beam. */
const SHORTEST_MEMBER = 0.35;

function roleOf(category: string, name: string | null, box: number[] | undefined): Role {
  const classRole = CLASS_ROLE.find(([rx]) => rx.test(category))?.[1] ?? 'other';
  if (classRole === 'fastener') return classRole;
  const up = box ? box[4] - box[1] : NaN;
  const flat = box ? Math.hypot(box[3] - box[0], box[5] - box[2]) : NaN;
  const longest = Math.max(up, flat);
  const named = name ? NAME_ROLE.find(([rx]) => rx.test(name))?.[1] : undefined;
  // "Bolt" in the name of something large is a description, not a bolt.
  if (named && !(named === 'fastener' && !(longest * 1000 <= SMALL_FASTENER_MM))) return named;

  let role = classRole;
  if (classRole === 'fitting' && name) {
    if (PLATE_NAME.test(name)) return 'plate';
    if (MEMBER_NAME.test(name) && longest >= SHORTEST_MEMBER) role = 'beam';
  }
  if (role === 'beam' || role === 'column') {
    if (!box) return role;
    if (longest < SHORTEST_MEMBER) return 'fitting';
    // Exporters mislabel direction too: trust the way the piece really runs.
    if (role === 'column') return flat > up ? 'beam' : 'column';
    return up > flat * 2 && up > 1 ? 'column' : 'beam';
  }
  return role;
}

const lower = (s: string) => s.trim().toLowerCase();

class Properties {
  private readonly sets: PropertySet[];
  constructor(sets: PropertySet[]) { this.sets = sets; }

  /** First match of any name, looking through the sets in the given order of preference. */
  find(names: string[], prefer?: RegExp): { value: unknown; type?: string } | null {
    const passes = prefer ? [this.sets.filter((s) => prefer.test(s.name)), this.sets] : [this.sets];
    for (const sets of passes) for (const name of names) for (const set of sets) {
      const hit = set.props.get(name);
      if (hit && hit.value !== null && hit.value !== undefined && hit.value !== '') return hit;
    }
    return null;
  }
  text(names: string[], prefer?: RegExp): string | null { return meaningful(this.find(names, prefer)?.value); }
  number(names: string[], prefer?: RegExp): number {
    const value = this.find(names, prefer)?.value;
    const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
    return Number.isFinite(n) ? n : NaN;
  }
}

const PART_MARK = ['part mark', 'part_mark', 'partmark', 'part position', 'part pos', 'part_pos', 'part number', 'piece mark', 'piecemark', 'mark'];
const ASSEMBLY_MARK = ['assembly/cast unit mark', 'assembly mark', 'assembly_mark', 'assemblymark', 'assembly position', 'assembly pos', 'assembly_pos', 'cast unit mark', 'main mark'];
const POSITION = ['assembly/cast unit position code', 'position code', 'assembly position code', 'grid position', 'grid location'];
const PROFILE = ['profile', 'profile name', 'section', 'section name', 'cross section', 'shape'];
const PROFILE_SHAPED = /^[A-Z]{1,5}[ _-]?\d|^\d+([.,]\d+)?\s*[xX*×]\s*\d|^(PL|FL|HE|IPE|UPN|UPE|CHS|RHS|SHS|L|W|C|T|O|D)\W?\d/i;
/** Values worth finding by search although they have no column of their own. */
const SEARCHABLE_EXTRA = /mark|number|code|name|class|finish|standard|size|reference|comment|note|zone|lot|phase|type|description|location/i;

/** Detailing programs put the piece mark in Tag. Revit puts an internal number there. */
function markFromTag(tag: string | null, application: string): string | null {
  if (!tag || isGeneratedId(tag) || tag.length > 40) return null;
  const detailing = /tekla|advance steel|sds|bocad|strucad|prosteel|xsteel/i.test(application);
  return detailing || !/^\d{5,}$/.test(tag) ? tag : null;
}

export function buildIndex(source: ModelSource): StoredIndex {
  const { physical, relations } = source;
  const ids = (id: number, relation: string) => relations.get(id)?.data[relation] ?? [];
  const attr = (a: Attributes | undefined, name: string) => meaningful(a?.[name]?.value);

  // --- What the elements point to: parents, property sets, types and materials.
  const parentOf = new Map<number, number>();
  const linked = new Set<number>();
  const groups = new Set<number>();
  for (const [id] of physical) {
    let child = id;
    for (let depth = 0; depth < 8; depth++) {
      const parent = ids(child, 'Decomposes')[0];
      if (parent === undefined || parentOf.has(child)) break;
      parentOf.set(child, parent);
      groups.add(parent);
      child = parent;
    }
  }
  const spatial = new Set(['IFCPROJECT', 'IFCSITE', 'IFCBUILDING', 'IFCBUILDINGSTOREY', 'IFCSPACE'].flatMap((c) => source.categories[c] ?? []));
  for (const id of spatial) groups.delete(id);
  for (const id of source.categories.IFCELEMENTASSEMBLY ?? []) if (ids(id, 'IsDecomposedBy').length > 0) groups.add(id);
  for (const id of [...physical.keys(), ...groups]) {
    for (const rel of ['IsDefinedBy', 'IsTypedBy', 'HasAssociations', 'HasPropertySets']) for (const target of ids(id, rel)) linked.add(target);
  }
  for (const id of [...linked]) for (const target of ids(id, 'HasPropertySets')) linked.add(target);
  const sets = [...linked].filter((id) => relations.get(id)?.data.HasProperties || relations.get(id)?.data.Quantities);
  const values = new Set<number>();
  for (const id of sets) for (const rel of ['HasProperties', 'Quantities']) for (const v of ids(id, rel)) values.add(v);
  // IFC4 materials: usages point to sets, sets to layers or profiles, those to the material.
  let frontier = [...linked].filter((id) => !relations.get(id)?.data.HasProperties);
  const MATERIAL_LINKS = ['ForProfileSet', 'ForLayerSet', 'MaterialProfiles', 'MaterialLayers', 'Material', 'Materials', 'MaterialConstituents'];
  const materialNodes = new Set<number>();
  for (let depth = 0; depth < 4 && frontier.length > 0; depth++) {
    frontier = frontier.flatMap((id) => MATERIAL_LINKS.flatMap((rel) => ids(id, rel))).filter((id) => !materialNodes.has(id));
    for (const id of frontier) materialNodes.add(id);
  }
  const storeys = source.categories.IFCBUILDINGSTOREY ?? [];
  const unitIds = [...(source.categories.IFCSIUNIT ?? []), ...(source.categories.IFCCONVERSIONBASEDUNIT ?? [])];
  const info = source.attributes([...groups, ...linked, ...values, ...materialNodes, ...storeys, ...unitIds, ...(source.categories.IFCPROJECT ?? [])]);

  const propertySets = new Map<number, PropertySet>();
  for (const id of sets) {
    const props: PropertySet['props'] = new Map();
    for (const rel of ['HasProperties', 'Quantities']) for (const v of ids(id, rel)) {
      const a = info.get(v);
      const name = attr(a, 'Name');
      if (!a || !name) continue;
      const cell = a.NominalValue ?? a.LengthValue ?? a.WeightValue ?? a.AreaValue ?? a.VolumeValue ?? a.CountValue ?? a.TimeValue;
      if (cell) props.set(lower(name), { name, value: cell.value, type: cell.type });
    }
    propertySets.set(id, { name: attr(info.get(id), 'Name') ?? '', props });
  }
  const propertiesOf = (id: number) => {
    const own: PropertySet[] = [];
    const inherited: PropertySet[] = [];
    let type: Attributes | undefined;
    for (const rel of ['IsDefinedBy', 'IsTypedBy']) for (const target of ids(id, rel)) {
      const set = propertySets.get(target);
      if (set) own.push(set);
      else if (info.has(target)) {
        type = info.get(target);
        for (const s of ids(target, 'HasPropertySets')) { const t = propertySets.get(s); if (t) inherited.push(t); }
      }
    }
    return { props: new Properties([...own, ...inherited]), sets: own, type };
  };
  const materialOf = (id: number): string | null => {
    const queue = [...ids(id, 'HasAssociations')];
    for (let i = 0; i < queue.length && i < 12; i++) {
      const name = attr(info.get(queue[i]), 'Name');
      const next = MATERIAL_LINKS.flatMap((rel) => ids(queue[i], rel));
      if (name && next.length === 0) return name;
      queue.push(...next);
    }
    return null;
  };

  // --- Rows: assemblies first, then everything that has a shape.
  const order = [...new Set([...groups, ...physical.keys()])];
  const count = order.length;
  const rowOf = new Map(order.map((id, row) => [id, row]));
  const strings: string[] = [''];
  const stringId = new Map<string, number>([['', 0]]);
  const intern = (text: string | null): number => {
    if (!text) return 0;
    let at = stringId.get(text);
    if (at === undefined) { at = strings.length; strings.push(text); stringId.set(text, at); }
    return at;
  };

  const text = Object.fromEntries(TEXT_COLUMNS.map((c) => [c, new Uint32Array(count)])) as Record<TextColumn, Uint32Array>;
  const num = Object.fromEntries(NUMBER_COLUMNS.map((c) => [c, new Float64Array(count).fill(NaN)])) as Record<NumberColumn, Float64Array>;
  const id = new Uint32Array(count);
  const parent = new Int32Array(count).fill(-1);
  const role = new Uint8Array(count);
  const flags = new Uint8Array(count);
  const box = new Float32Array(count * 6).fill(NaN);
  const guids: string[] = new Array(count).fill('');
  const extraStart = new Uint32Array(count + 1);
  const extra: number[] = [];

  const unitRows = unitIds.map((u) => ({ a: info.get(u), conversion: (source.categories.IFCCONVERSIONBASEDUNIT ?? []).includes(u) }));
  const units: ModelUnits = unitsFromIfc(
    unitRows.filter((u) => !u.conversion).map((u) => ({ type: String(u.a?.UnitType?.value ?? ''), prefix: attr(u.a, 'Prefix'), name: String(u.a?.Name?.value ?? '') })),
    unitRows.filter((u) => u.conversion).map((u) => ({ type: String(u.a?.UnitType?.value ?? ''), name: String(u.a?.Name?.value ?? '') })),
  );

  const categoryOf = new Map<number, string>();
  for (const [category, members] of Object.entries(source.categories)) for (const m of members) if (groups.has(m)) categoryOf.set(m, category);

  const tagMarks = new Map<number, string>();
  const describe = (row: number, itemId: number) => {
    const item = physical.get(itemId);
    const a: (Attributes & { guid?: string }) | undefined = item?.data ?? info.get(itemId);
    const category = item?.category ?? categoryOf.get(itemId) ?? '';
    const isGroup = groups.has(itemId);
    const { props, sets: own, type } = propertiesOf(itemId);
    const itemBox = source.boxes.get(itemId);
    const name = (isGroup ? props.text(['assembly/cast unit name', 'assembly name']) : null) ?? attr(a, 'Name');
    const fastener = FASTENER.test(category);

    id[row] = itemId;
    guids[row] = item?.guid ?? a?.guid ?? '';
    role[row] = ROLES.indexOf(isGroup ? 'assembly' : roleOf(category, [name, attr(a, 'ObjectType')].filter(Boolean).join(' ') || null, itemBox));
    if (itemBox) { box.set(itemBox, row * 6); flags[row] |= FLAG.geometry; }

    const rawTag = attr(a, 'Tag');
    const tag = rawTag && !isGeneratedId(rawTag) ? rawTag : null;
    const tagMark = fastener ? null : markFromTag(rawTag, source.application);
    const description = attr(a, 'Description');
    const objectType = attr(a, 'ObjectType');
    const typeName = attr(type, 'Name');
    const material = fastener ? null : materialOf(itemId);
    const cells: Record<TextColumn, string | null> = {
      ifcClass: category,
      tag,
      name: fastener ? props.text(['bolt name']) ?? name : name,
      partMark: isGroup || fastener ? null : props.text(PART_MARK, /tekla|common|identity|mark/i),

      asmMark: isGroup ? props.text(ASSEMBLY_MARK, /assembly/i) ?? tagMark ?? null : props.text(ASSEMBLY_MARK),
      profile: isGroup || fastener ? null
        : props.text(PROFILE, /tekla|common/i)
          ?? [typeName, objectType, description].find((v) => v && PROFILE_SHAPED.test(v)) ?? null,
      material,
      grade: props.text(['grade', 'material grade', 'steel grade'], /tekla|common/i) ?? (material?.includes('/') ? meaningful(material.split('/').slice(1).join('/')) : null),
      position: props.text(POSITION),
      top: props.text(['top elevation', 'assembly/cast unit top elevation']),
      bottom: props.text(['bottom elevation', 'assembly/cast unit bottom elevation']),
      phase: props.text(['phase', 'phase number', 'phase name']),
    };
    for (const column of TEXT_COLUMNS) text[column][row] = intern(cells[column]);
    if (!isGroup && !cells.partMark && tagMark) tagMarks.set(row, tagMark);

    const quantities = /quantit/i;
    num.length[row] = props.number(['length', 'bolt length', 'net length'], quantities);
    num.width[row] = props.number(['width'], quantities);
    num.height[row] = props.number(['height', 'depth'], quantities);
    num.weight[row] = props.number(isGroup ? ['assembly/cast unit weight', 'weight', 'netweight', 'grossweight'] : ['weight', 'net weight', 'netweight', 'gross weight', 'grossweight'], quantities);
    if (fastener) {
      const nominal = Number(a?.NominalLength?.value ?? NaN);
      if (Number.isFinite(nominal) && Number.isNaN(num.length[row])) num.length[row] = nominal;
      const millimetres = (num.length[row] * METRES_PER[units.length]) / 0.001;
      // Unknown length: a plain bolt set is always small, so only a known long one is kept.
      if (!(millimetres > SMALL_FASTENER_MM)) flags[row] |= FLAG.small;
    } else if (ROLES[role[row]] === 'fastener') flags[row] |= FLAG.small;

    extraStart[row] = extra.length;
    const known = new Set(TEXT_COLUMNS.map((c) => text[c][row]));
    for (const set of own) for (const { name: propName, value } of set.props.values()) {
      if (typeof value !== 'string' || value.length > 80 || !SEARCHABLE_EXTRA.test(propName)) continue;
      const clean = meaningful(value);
      if (!clean || isGeneratedId(clean)) continue;
      const at = intern(clean);
      if (!known.has(at)) { known.add(at); extra.push(at); }
    }
    for (const v of [description, objectType, typeName]) {
      const at = intern(v && v.length <= 80 && !isGeneratedId(v) ? v : null);
      if (at && !known.has(at)) { known.add(at); extra.push(at); }
    }
  };
  order.forEach((itemId, row) => describe(row, itemId));
  extraStart[count] = extra.length;

  // --- Parts and assemblies complete each other.
  const mainPart = new Map<number, number>();
  /** The main part carries the assembly's own mark; without one, it is the heaviest. */
  const isMainPart = (row: number, p: number): boolean => {
    if (!(flags[row] & FLAG.geometry) || ROLES[role[row]] === 'fastener') return false;
    const best = mainPart.get(p);
    if (best === undefined) return true;
    const carries = (r: number) => text.asmMark[p] !== 0 && text.tag[r] === text.asmMark[p];
    if (carries(row) !== carries(best)) return carries(row);
    return (num.weight[row] || 0) > (num.weight[best] || 0);
  };
  for (let row = 0; row < count; row++) {
    const up = parentOf.get(id[row]);
    const p = up === undefined ? undefined : rowOf.get(up);
    if (p === undefined) continue;
    parent[row] = p;
    for (const c of ['asmMark', 'position'] as const) {
      if (!text[c][p] && text[c][row]) text[c][p] = text[c][row];
      if (text[c][p]) text[c][row] = text[c][p];
    }
    if (!text.phase[p]) text.phase[p] = text.phase[row];
    if (isMainPart(row, p)) mainPart.set(p, row);
    for (let b = 0; b < 6; b++) {
      const own = box[row * 6 + b];
      const sum = box[p * 6 + b];
      if (!Number.isNaN(own)) box[p * 6 + b] = Number.isNaN(sum) ? own : b < 3 ? Math.min(sum, own) : Math.max(sum, own);
    }
  }

  for (const [p, row] of mainPart) {
    for (const c of ['profile', 'material', 'grade'] as const) text[c][p] ||= text[c][row];
    if (Number.isNaN(num.length[p])) num.length[p] = num.length[row];
    if (text.profile[row] || !Number.isNaN(num.length[row])) flags[p] |= FLAG.fromMainPart;
  }
  // Some exports repeat the assembly's mark in the tag of its main part. That is not a part mark, so it isn't shown as one.
  for (const [row, mark] of tagMarks) if (mark !== strings[text.asmMark[row]]) text.partMark[row] = intern(mark);

  // --- Heights: compare what the model writes with where the shapes are.
  const offsets: number[] = [];
  for (let row = 0; row < count && offsets.length < 4000; row++) {
    if (!(flags[row] & FLAG.geometry) || !text.top[row]) continue;
    const written = parseElevation(strings[text.top[row]]);
    if (written !== null) offsets.push(written - box[row * 6 + 4]);
  }
  offsets.sort((x, y) => x - y);
  // Written elevations decide, because they may count from another zero. Without any, the file's own zero is used.
  const elevationOffset = Math.round((offsets.length > 0 ? offsets[offsets.length >> 1] : source.heightShift) * 1000) / 1000;
  for (let row = 0; row < count; row++) {
    if (Number.isNaN(box[row * 6]) || (text.top[row] && text.bottom[row])) continue;
    text.top[row] ||= intern(formatElevation(box[row * 6 + 4] + elevationOffset));
    text.bottom[row] ||= intern(formatElevation(box[row * 6 + 1] + elevationOffset));
    flags[row] |= FLAG.measuredElevation;
  }

  const levelInput: LevelInput = {
    offset: elevationOffset,
    storeys: storeys.map((s) => ({ name: attr(info.get(s), 'Name'), elevation: Number(info.get(s)?.Elevation?.value ?? NaN), elements: ids(s, 'ContainsElements').length })),
    grids: source.grids,
    pieces: [],
  };
  for (let row = 0; row < count; row++) {
    const kind = ROLES[role[row]];
    if (!(flags[row] & FLAG.geometry) || !['beam', 'grating', 'slab', 'plate'].includes(kind)) continue;
    const at = row * 6;
    const span = Math.hypot(box[at + 3] - box[at], box[at + 5] - box[at + 2]);
    if (span > 0.8 && span > 2 * (box[at + 4] - box[at + 1])) levelInput.pieces.push({ top: box[at + 4], weight: span });
  }

  return {
    version: INDEX_VERSION,
    schema: source.schema,
    application: source.application,
    projectName: attr(info.get((source.categories.IFCPROJECT ?? [])[0]), 'Name'),
    units, elevationOffset, count, strings, guids, id, parent, role, flags, text, num, box,
    extraStart, extra: Uint32Array.from(extra),
    levels: computeLevels(levelInput),
  };
}
