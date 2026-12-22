import type { FragmentsModel } from '@thatopen/fragments';

export interface DetailGroup { title: string; rows: { name: string; value: string }[] }

type Cell = { value: unknown; type?: string };
type Item = Record<string, Cell | Item[]>;

const LINKS = ['IsDefinedBy', 'HasAssociations', 'IsTypedBy', 'HasPropertySets', 'HasProperties', 'Quantities', 'Material', 'Materials', 'MaterialLayers', 'MaterialProfiles', 'ForLayerSet', 'ForProfileSet'];
const SKIP = new Set(['_category', '_localId', '_guid', 'OwnerHistory', 'Name']);

const isItems = (v: Cell | Item[] | undefined): v is Item[] => Array.isArray(v);
const textOf = (cell: Cell | Item[] | undefined): string | null => {
  if (!cell || isItems(cell) || cell.value === null || cell.value === undefined || typeof cell.value === 'object') return null;
  const text = typeof cell.value === 'number' ? String(Math.round(cell.value * 10000) / 10000) : String(cell.value).trim();
  return text === '' ? null : text;
};

/** Everything the file says about one element, exactly as it was written there, grouped as it was grouped. */
export async function readDetails(model: FragmentsModel, id: number): Promise<DetailGroup[]> {
  const [item] = (await model.getItemsData([id], {
    attributesDefault: true,
    relationsDefault: { attributes: false, relations: false },
    relations: Object.fromEntries(LINKS.map((name) => [name, { attributes: true, relations: true }])),
  })) as unknown as Item[];
  if (!item) return [];

  const groups: DetailGroup[] = [];
  const own: DetailGroup = { title: textOf(item._category) ?? '', rows: [] };
  for (const [name, cell] of Object.entries(item)) {
    if (SKIP.has(name) && name !== 'Name') continue;
    const value = textOf(cell);
    if (value !== null) own.rows.push({ name, value });
  }
  if (own.rows.length > 0) groups.push(own);

  const seen = new Set<Item>();
  const visit = (node: Item, depth: number) => {
    if (seen.has(node) || depth > 6) return;
    seen.add(node);
    const members = [...(isItems(node.HasProperties) ? node.HasProperties : []), ...(isItems(node.Quantities) ? node.Quantities : [])];
    const title = textOf(node.Name) ?? textOf(node._category) ?? '';
    const rows: DetailGroup['rows'] = [];
    for (const member of members) {
      const name = textOf(member.Name);
      if (!name) continue;
      const value = Object.entries(member).filter(([key]) => /Value$/.test(key)).map(([, cell]) => textOf(cell)).find((v) => v !== null);
      if (value) rows.push({ name, value });
    }
    if (members.length === 0 && depth > 0) {
      for (const [name, cell] of Object.entries(node)) { const value = SKIP.has(name) ? null : textOf(cell); if (value !== null) rows.push({ name, value }); }
      if (rows.length === 0 && textOf(node.Name) && /MATERIAL/i.test(textOf(node._category) ?? '')) rows.push({ name: 'Material', value: title });
    }
    if (rows.length > 0) groups.push({ title, rows });
    for (const link of LINKS) if (link !== 'HasProperties' && link !== 'Quantities' && isItems(node[link])) for (const next of node[link] as Item[]) visit(next, depth + 1);
  };
  visit(item, 0);
  return groups;
}
