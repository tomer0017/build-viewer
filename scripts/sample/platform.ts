/**
 * Writes an invented steel platform as an IFC file, structured the way Tekla
 * Structures exports one: assemblies with repeated marks, main parts, plates
 * and bolts, elevations as text, and one storey called "Undefined".
 * It is the sample plan in the app and the model the tests run on. Nothing in
 * it comes from a real project.
 */
export interface PlatformOptions {
  schema?: 'IFC2X3' | 'IFC4';
  /** Grids named by site height, 120 m above the model's own zero, as some offices do. */
  siteGrids?: boolean;
  /** More bays, for tests that need weight. */
  bays?: number;
  /** Which style of part marks: Tekla property sets, or the mark in Tag only. */
  partMarks?: boolean;
}

type V = [number, number, number];
type Section =
  | { type: 'I'; b: number; h: number; web: number; flange: number }
  | { type: 'L'; a: number; t: number }
  | { type: 'plate'; x: number; y: number }
  | { type: 'rod'; r: number }
  | { type: 'tube'; r: number; t: number };

interface Part {
  cls: 'BEAM' | 'COLUMN' | 'MEMBER' | 'PLATE' | 'MECHANICALFASTENER'; name: string; profile: string; section: Section; from: V; to: V; up?: V; mark?: string; weight?: number; colour: keyof typeof COLOURS;
}
interface Assembly { mark: string; name: string; position: string; parts: Part[] }

const COLOURS = { column: [0.16, 0.38, 0.62], beam: [0.36, 0.54, 0.32], brace: [0.72, 0.3, 0.24], plate: [0.6, 0.63, 0.67], grating: [0.74, 0.76, 0.78], rail: [0.86, 0.66, 0.18], bolt: [0.3, 0.32, 0.35] } as const;
const HEA240: Section = { type: 'I', b: 240, h: 230, web: 7.5, flange: 12 };
const IPE300: Section = { type: 'I', b: 150, h: 300, web: 7.1, flange: 10.7 };
const IPE200: Section = { type: 'I', b: 100, h: 200, web: 5.6, flange: 8.5 };
const ROW = ['A', 'B', 'C'];
const [BAY_X, BAY_Y] = [6000, 5000];

const bolts = (at: V[], axis: V, length: number, size: number): Part[] => at.map((from) => ({
  cls: 'MECHANICALFASTENER', name: 'Bolt assembly', profile: '', section: { type: 'rod', r: size / 2 }, from, to: [from[0] + axis[0] * length, from[1] + axis[1] * length, from[2] + axis[2] * length], colour: 'bolt',
}));

export function platform({ bays = 3 }: { bays?: number } = {}): Assembly[] {
  const out: Assembly[] = [];
  const lines = Array.from({ length: bays + 1 }, (_, i) => i);

  for (const i of lines) for (let j = 0; j < 3; j++) {
    const [x, y] = [i * BAY_X, j * BAY_Y];
    const corner = (i === 0 || i === bays) && j !== 1;
    const mark = corner ? 'K1' : j === 1 ? 'K3' : 'K2';
    out.push({
      mark, name: 'COLUMN', position: `${i + 1}/${ROW[j]}`,
      parts: [
        { cls: 'COLUMN', name: 'COLUMN', profile: 'HEA240', section: HEA240, from: [x, y, 20], to: [x, y, 8000], mark: `${mark}-1`, weight: 481.2, colour: 'column' },
        { cls: 'PLATE', name: 'BASE PLATE', profile: 'PL20*400', section: { type: 'plate', x: 400, y: 400 }, from: [x, y, 0], to: [x, y, 20], mark: 'P1', weight: 25.1, colour: 'plate' },
        ...bolts([[x - 150, y - 150, -330], [x + 150, y - 150, -330], [x - 150, y + 150, -330], [x + 150, y + 150, -330]], [0, 0, 1], 400, 24),
      ],
    });
  }

  for (const [level, top] of [4000, 8000].entries()) {
    for (const i of lines) for (let j = 0; j < 2; j++) {
      const x = i * BAY_X;
      const [y0, y1] = [j * BAY_Y + 120, (j + 1) * BAY_Y - 120];
      const z = top - 150;
      out.push({
        mark: level === 0 ? 'B1' : 'B2', name: 'BEAM', position: `${i + 1}/${ROW[j]}-${ROW[j + 1]}`,
        parts: [
          { cls: 'BEAM', name: 'BEAM', profile: 'IPE300', section: IPE300, from: [x, y0 + 12, z], to: [x, y1 - 12, z], mark: level === 0 ? 'B1-1' : 'B2-1', weight: 199.9, colour: 'beam' },
          ...[y0, y1 - 12].map((y): Part => ({ cls: 'PLATE', name: 'END PLATE', profile: 'PL12*160', section: { type: 'plate', x: 160, y: 320 }, from: [x, y, z], to: [x, y + 12, z], mark: 'P2', weight: 4.8, colour: 'plate' })),
          ...bolts([[x - 50, y0 - 14, z + 90], [x + 50, y0 - 14, z + 90], [x - 50, y0 - 14, z - 90], [x + 50, y0 - 14, z - 90]], [0, 1, 0], 45, 16),
        ],
      });
    }
    for (let i = 0; i < bays; i++) for (let j = 0; j < 3; j++) {
      const y = j * BAY_Y;
      const [x0, x1] = [i * BAY_X + 125, (i + 1) * BAY_X - 125];
      const z = top - 100;
      // One beam of its own, so there is something to find that exists only once.
      const single = level === 1 && i === 1 && j === 1;
      const mark = single ? 'B12' : level === 0 ? 'B10' : 'B11';
      out.push({
        mark, name: 'BEAM', position: `${i + 1}-${i + 2}/${ROW[j]}`,
        parts: [
          { cls: 'BEAM', name: 'BEAM', profile: 'IPE200', section: IPE200, from: [x0 + 10, y, z], to: [x1 - 10, y, z], mark: `${mark}-1`, weight: 128.4, colour: 'beam' },
          ...[x0, x1 - 10].map((x): Part => ({ cls: 'PLATE', name: 'END PLATE', profile: 'PL10*110', section: { type: 'plate', x: 110, y: 210 }, from: [x, y, z], to: [x + 10, y, z], mark: 'P3', weight: 1.8, colour: 'plate' })),
          ...(single ? [{ cls: 'PLATE', name: 'STIFFENER', profile: 'PL8*45', section: { type: 'plate', x: 45, y: 180 }, from: [(x0 + x1) / 2, y + 27, z], to: [(x0 + x1) / 2 + 8, y + 27, z], mark: 'P7', weight: 0.5, colour: 'plate' } satisfies Part] : []),
          ...bolts([[x0 - 14, y - 30, z + 55], [x0 - 14, y + 30, z + 55], [x0 - 14, y - 30, z - 55], [x0 - 14, y + 30, z - 55]], [1, 0, 0], 45, 16),
        ],
      });
    }
  }

  for (const y of [0, 2 * BAY_Y]) for (const [from, to] of [[[0, y, 250], [BAY_X, y, 3750]], [[BAY_X, y, 250], [0, y, 3750]]] as [V, V][]) {
    out.push({ mark: 'D1', name: 'BRACE', position: `1-2/${y === 0 ? 'A' : 'C'}`, parts: [{ cls: 'MEMBER', name: 'BRACE', profile: 'L80*8', section: { type: 'L', a: 80, t: 8 }, from, to, mark: 'D1-1', weight: 67.1, colour: 'brace' }] });
  }

  for (let i = 0; i < bays; i++) for (let j = 0; j < 2; j++) {
    if (i === bays - 1 && j === 1) continue; // an opening, where a stair would come up
    const at: V = [(i + 0.5) * BAY_X, (j + 0.5) * BAY_Y, 4005];
    out.push({ mark: 'G1', name: 'GRATING', position: `${i + 1}-${i + 2}/${ROW[j]}-${ROW[j + 1]}`, parts: [{ cls: 'PLATE', name: 'GRATING', profile: 'GR30*3', section: { type: 'plate', x: BAY_X - 160, y: BAY_Y - 160 }, from: at, to: [at[0], at[1], at[2] + 30], up: [0, 1, 0], mark: 'G1-1', weight: 640, colour: 'grating' }] });
  }

  const tube: Section = { type: 'tube', r: 21.2, t: 3 };
  for (const [side, y] of [0, 2 * BAY_Y].entries()) for (let i = 0; i < bays; i++) {
    const [x0, x1] = [i * BAY_X + 200, (i + 1) * BAY_X - 200];
    const out0 = side === 0 ? y - 90 : y + 90;
    const rail = (from: V, to: V, mark: string): Part => ({ cls: 'BEAM', name: 'HANDRAIL', profile: 'CHS42.4*3', section: tube, from, to, mark, weight: 6.1, colour: 'rail' });
    out.push({
      mark: 'R1', name: 'HANDRAIL', position: `${i + 1}-${i + 2}/${side === 0 ? 'A' : 'C'}`,
      parts: [
        rail([x0, out0, 5100], [x1, out0, 5100], 'R1-1'), rail([x0, out0, 4600], [x1, out0, 4600], 'R1-2'),
        ...[0, 1, 2, 3].map((k) => rail([x0 + ((x1 - x0) / 3) * k, out0, 3900], [x0 + ((x1 - x0) / 3) * k, out0, 5080], 'R1-3')),
      ],
    });
  }
  return out;
}

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
const real = (n: number) => { const s = String(Math.round(n * 1e6) / 1e6); return s.includes('.') ? s : `${s}.`; };
const unit = (v: V): V => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const elevation = (mm: number) => `${mm < 0 ? '-' : '+'}${Math.abs(mm / 1000).toFixed(3)}`;

export function platformIfc(options: PlatformOptions = {}): string {
  const { schema = 'IFC2X3', siteGrids = false, bays = 3, partMarks = true } = options;
  const v4 = schema === 'IFC4';
  const lines: string[] = [];
  let last = 0;
  let serial = 0;
  const add = (text: string): string => { last++; lines.push(`#${last}= ${text};`); return `#${last}`; };
  const guid = () => {
    let n = ++serial * 7919;
    let text = '';
    for (let i = 0; i < 21; i++) { text = DIGITS[(n + i * 11) % 64] + text; n = Math.floor(n / 64); }
    return `'${serial % 4}${text}'`;
  };
  const point = (v: readonly number[]) => add(`IFCCARTESIANPOINT((${v.map(real).join(',')}))`);
  const direction = (v: readonly number[]) => add(`IFCDIRECTION((${v.map(real).join(',')}))`);

  const person = add("IFCPERSON($,'Sample',$,$,$,$,$,$)");
  const company = add("IFCORGANIZATION($,'BuildArtLab sample',$,$,$)");
  const both = add(`IFCPERSONANDORGANIZATION(${person},${company},$)`);
  const application = add(`IFCAPPLICATION(${company},'1.0','Tekla Structures (sample)','Sample')`);
  const owner = add(`IFCOWNERHISTORY(${both},${application},$,.ADDED.,$,$,$,1700000000)`);
  const origin = point([0, 0, 0]);
  const axes = add(`IFCAXIS2PLACEMENT3D(${origin},$,$)`);
  const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${axes},$)`);
  const units = ['(*,.LENGTHUNIT.,.MILLI.,.METRE.)', '(*,.AREAUNIT.,$,.SQUARE_METRE.)', '(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)', '(*,.MASSUNIT.,.KILO.,.GRAM.)', '(*,.PLANEANGLEUNIT.,$,.RADIAN.)'].map((u) => add(`IFCSIUNIT${u}`));
  const unitSet = add(`IFCUNITASSIGNMENT((${units.join(',')}))`);
  const project = add(`IFCPROJECT(${guid()},${owner},'10417 Sample platform',$,$,$,$,(${context}),${unitSet})`);
  const place = (on: string | null, at = axes) => add(`IFCLOCALPLACEMENT(${on ?? '$'},${at})`);
  const site = add(`IFCSITE(${guid()},${owner},'Undefined',$,$,${place(null)},$,$,.ELEMENT.,$,$,$,$,$)`);
  const building = add(`IFCBUILDING(${guid()},${owner},'Undefined',$,$,${place(null)},$,$,.ELEMENT.,$,$,$)`);
  const floorPlace = place(null);
  const storey = add(`IFCBUILDINGSTOREY(${guid()},${owner},'Undefined',$,$,${floorPlace},$,$,.ELEMENT.,0.)`);
  for (const [parent, child] of [[project, site], [site, building], [building, storey]]) add(`IFCRELAGGREGATES(${guid()},${owner},$,$,${parent},(${child}))`);

  const styles = new Map(Object.entries(COLOURS).map(([name, [r, g, b]]) => {
    const rendering = add(`IFCSURFACESTYLERENDERING(${add(`IFCCOLOURRGB($,${real(r)},${real(g)},${real(b)})`)},0.,$,$,$,$,$,$,.NOTDEFINED.)`);
    const style = add(`IFCSURFACESTYLE('${name}',.BOTH.,(${rendering}))`);
    return [name, v4 ? style : add(`IFCPRESENTATIONSTYLEASSIGNMENT((${style}))`)];
  }));

  const profiles = new Map<string, string>();
  const profileOf = (s: Section): string => {
    const key = JSON.stringify(s);
    const known = profiles.get(key);
    if (known) return known;
    const at = add(`IFCAXIS2PLACEMENT2D(${point([0, 0])},$)`);
    const made = s.type === 'I' ? add(`IFCISHAPEPROFILEDEF(.AREA.,$,${at},${real(s.b)},${real(s.h)},${real(s.web)},${real(s.flange)},$${v4 ? ',$,$' : ''})`)
      : s.type === 'L' ? add(`IFCLSHAPEPROFILEDEF(.AREA.,$,${at},${real(s.a)},${real(s.a)},${real(s.t)},$,$,$${v4 ? '' : ',$,$'})`)
        : s.type === 'plate' ? add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${at},${real(s.x)},${real(s.y)})`)
          : s.type === 'rod' ? add(`IFCCIRCLEPROFILEDEF(.AREA.,$,${at},${real(s.r)})`)
            : add(`IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,$,${at},${real(s.r)},${real(s.t)})`);
    profiles.set(key, made);
    return made;
  };

  const values = new Map<string, string>();
  const property = (name: string, type: string, value: string | number) => {
    const cell = typeof value === 'number' ? real(value) : `'${value}'`;
    const key = `${name}|${type}|${cell}`;
    const known = values.get(key);
    if (known) return known;
    const made = add(`IFCPROPERTYSINGLEVALUE('${name}',$,${type}(${cell}),$)`);
    values.set(key, made);
    return made;
  };
  const properties = (element: string, name: string, list: string[]) => {
    const set = add(`IFCPROPERTYSET(${guid()},${owner},'${name}',$,(${list.join(',')}))`);
    add(`IFCRELDEFINESBYPROPERTIES(${guid()},${owner},$,$,(${element}),${set})`);
  };

  const steel: string[] = [];
  const contained: string[] = [];
  const material = add("IFCMATERIAL('STEEL/S355JR'" + (v4 ? ',$,$)' : ')'));

  for (const assembly of platform({ bays })) {
    const members: string[] = [];
    const ends = assembly.parts.filter((p) => p.cls !== 'MECHANICALFASTENER').flatMap((p) => {
      const upright = Math.abs(p.to[2] - p.from[2]) > 1;
      const half = upright ? 0 : p.section.type === 'I' ? p.section.h / 2 : p.section.type === 'plate' ? p.section.y / 2 : p.section.type === 'L' ? p.section.a / 2 : p.section.r;
      return [Math.min(p.from[2], p.to[2]) - half, Math.max(p.from[2], p.to[2]) + half];
    });
    const [bottom, top] = [Math.min(...ends), Math.max(...ends)];
    for (const part of assembly.parts) {
      const along = unit([part.to[0] - part.from[0], part.to[1] - part.from[1], part.to[2] - part.from[2]]);
      const length = Math.hypot(part.to[0] - part.from[0], part.to[1] - part.from[1], part.to[2] - part.from[2]);
      const up: V = part.up ?? (Math.abs(along[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1]);
      const side = unit(cross(up, along));
      const at = add(`IFCAXIS2PLACEMENT3D(${point(part.from)},${direction(along)},${direction(side)})`);
      const solid = add(`IFCEXTRUDEDAREASOLID(${profileOf(part.section)},${axes},${direction([0, 0, 1])},${real(length)})`);
      add(`IFCSTYLEDITEM(${solid},(${styles.get(part.colour)}),$)`);
      const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${context},'Body','SweptSolid',(${solid}))`)}))`);
      const head = `${guid()},${owner},'${part.name}',${part.profile ? `'${part.profile}'` : '$'},${part.profile ? `'${part.profile}'` : '$'},${place(floorPlace, at)},${shape}`;
      const kind = v4 ? ',$' : '';
      if (part.cls === 'MECHANICALFASTENER') {
        const size = part.section.type === 'rod' ? part.section.r * 2 : 0;
        const bolt = add(`IFCMECHANICALFASTENER(${head},$,${real(size)},${real(length)}${kind})`);
        members.push(bolt);
        properties(bolt, 'Tekla Bolt', [property('Bolt Name', 'IFCLABEL', `M${size}X${length}`), property('Bolt standard', 'IFCLABEL', '8.8'), property('Bolt count', 'IFCINTEGER', 1)]);
        continue;
      }
      const element = add(`IFC${part.cls}(${head},${part.mark ? `'${part.mark}'` : '$'}${kind})`);
      members.push(element);
      steel.push(element);
      const common = [property('Class', 'IFCLABEL', '3'), property('Phase', 'IFCLABEL', '1')];
      if (partMarks && part.mark) common.push(property('Part mark', 'IFCLABEL', part.mark));
      properties(element, 'Tekla Common', common);
      const wide = part.section.type === 'I' ? part.section.b : part.section.type === 'plate' ? part.section.x : part.section.type === 'L' ? part.section.a : part.section.r * 2;
      const high = part.section.type === 'I' ? part.section.h : part.section.type === 'plate' ? part.section.y : wide;
      properties(element, 'Tekla Quantity', [property('Length', 'IFCLENGTHMEASURE', length), property('Width', 'IFCLENGTHMEASURE', wide), property('Height', 'IFCLENGTHMEASURE', high), property('Weight', 'IFCMASSMEASURE', part.weight ?? 0)]);
    }
    const group = add(`IFCELEMENTASSEMBLY(${guid()},${owner},'${assembly.name}',$,$,${place(floorPlace)},$,'${assembly.mark}',.NOTDEFINED.,.NOTDEFINED.)`);
    contained.push(group);
    add(`IFCRELAGGREGATES(${guid()},${owner},$,$,${group},(${members.join(',')}))`);
    properties(group, 'Tekla Assembly', [
      property('Assembly/Cast unit Mark', 'IFCLABEL', assembly.mark), property('Assembly/Cast unit position code', 'IFCLABEL', assembly.position),
      property('Assembly/Cast unit top elevation', 'IFCLABEL', elevation(top)), property('Assembly/Cast unit bottom elevation', 'IFCLABEL', elevation(bottom)),
      property('Assembly/Cast unit weight', 'IFCMASSMEASURE', Math.round(assembly.parts.reduce((sum, p) => sum + (p.weight ?? 0), 0) * 10) / 10),
    ]);
  }
  add(`IFCRELASSOCIATESMATERIAL(${guid()},${owner},$,$,(${steel.join(',')}),${material})`);

  for (const [name, z] of siteGrids ? [['+124.000', 4000], ['+128.000', 8000]] as const : [['Platform', 0]] as const) {
    const line = (a: number[], b: number[]) => add(`IFCPOLYLINE((${point(a)},${point(b)}))`);
    const across = Array.from({ length: bays + 1 }, (_, i) => add(`IFCGRIDAXIS('${i + 1}',${line([i * BAY_X, -1500], [i * BAY_X, 2 * BAY_Y + 1500])},.T.)`));
    const along = ROW.map((r, j) => add(`IFCGRIDAXIS('${r}',${line([-1500, j * BAY_Y], [bays * BAY_X + 1500, j * BAY_Y])},.T.)`));
    const curves = add(`IFCGEOMETRICCURVESET((${line([0, 0], [bays * BAY_X, 0])}))`);
    const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${context},'FootPrint','GeometricCurveSet',(${curves}))`)}))`);
    contained.push(add(`IFCGRID(${guid()},${owner},'${name}',$,$,${place(floorPlace, add(`IFCAXIS2PLACEMENT3D(${point([0, 0, z])},$,$)`))},${shape},(${across.join(',')}),(${along.join(',')}),$${v4 ? ',$' : ''})`));
  }
  add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${guid()},${owner},$,$,(${contained.join(',')}),${storey})`);

  return [
    'ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');",
    "FILE_NAME('sample.ifc','2026-01-01T08:00:00',('Sample'),('BuildArtLab'),'Sample writer','Tekla Structures (sample)','');", `FILE_SCHEMA(('${schema}'));`, 'ENDSEC;', 'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;', '',
  ].join('\n');
}
