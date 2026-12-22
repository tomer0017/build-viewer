import type { SingleThreadedFragmentsModel } from '@thatopen/fragments';
import type { Attributes, ModelSource } from '../domain/build-index.ts';

type Vec3 = number[];

/** min/max of a box after the element's own placement and its place in the model. */
function placeBox(b: number[], t: { p: Vec3; x: Vec3; y: Vec3; z: Vec3 }): number[] {
  const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let corner = 0; corner < 8; corner++) {
    const x = b[corner & 1 ? 3 : 0];
    const y = b[corner & 2 ? 4 : 1];
    const z = b[corner & 4 ? 5 : 2];
    for (let axis = 0; axis < 3; axis++) {
      const v = t.p[axis] + t.x[axis] * x + t.y[axis] * y + t.z[axis] * z;
      if (v < out[axis]) out[axis] = v;
      if (v > out[axis + 3]) out[axis + 3] = v;
    }
  }
  return out;
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function frame(raw: { position: number[]; xDirection: number[]; yDirection: number[] }) {
  return { p: raw.position, x: raw.xDirection, y: raw.yDirection, z: cross(raw.xDirection, raw.yDirection) };
}

/** Reads a converted model straight from its data: no second parse of the IFC, no graphics needed. */
export function readSource(model: SingleThreadedFragmentsModel): ModelSource {
  const metadata = model.getMetadata<{ schema?: string; names?: string[] }>();
  const categories: Record<string, number[]> = {};
  for (const [name, ids] of Object.entries(model.getItemsOfCategories([/./]))) categories[name] = ids;

  const boxes = new Map<number, number[]>();
  const shapes = model.getRepresentations();
  const locals = new Map([...model.getLocalTransforms()].map(([id, t]) => [id, frame(t)]));
  const globals = new Map([...model.getGlobalTransforms()].map(([id, t]) => [id, { itemId: Number(t.itemId), ...frame(t) }]));
  for (const sample of model.getSamples().values()) {
    const shape = shapes.get(sample.representation);
    const local = locals.get(sample.localTransform);
    const global = globals.get(sample.item);
    if (!shape || !local || !global) continue;
    const placed = placeBox(placeBox(shape.bbox, local), global);
    const known = boxes.get(global.itemId);
    if (!known) boxes.set(global.itemId, placed);
    else for (let i = 0; i < 6; i++) known[i] = i < 3 ? Math.min(known[i], placed[i]) : Math.max(known[i], placed[i]);
  }

  const attributes: ModelSource['attributes'] = (ids) => {
    const known = [...new Set(ids)];
    const data = model.getItemsData(known, { attributesDefault: true, relationsDefault: { attributes: false, relations: false } });
    const out: ReturnType<ModelSource['attributes']> = new Map();
    for (const item of data) {
      const { _localId, _guid, _category, ...rest } = item as Record<string, { value: unknown }>;
      void _category;
      const guid = typeof _guid?.value === 'string' ? _guid.value : undefined;
      out.set(Number(_localId?.value), Object.assign(rest as Attributes, guid ? { guid } : {}) as Attributes & { guid?: string });
    }
    return out;
  };

  const grids: ModelSource['grids'] = [];
  const gridIds = categories.ThatOpenGrid ?? [];
  if (gridIds.length > 0) {
    for (const [, a] of attributes(gridIds)) {
      try {
        const grid = JSON.parse(String(a.data?.value ?? '')) as { name?: string; transform: number[] };
        // Column-major placement: the last column is the position, and its second value is the height.
        if (grid.name && Number.isFinite(grid.transform[13])) grids.push({ name: grid.name, y: grid.transform[13] });
      } catch { /* an unreadable grid only costs its name */ }
    }
  }

  return {
    schema: metadata.schema ?? '',
    application: metadata.names?.[5] || metadata.names?.[4] || '',
    categories,
    physical: model.getItems() as ModelSource['physical'],
    relations: model.getRelations() as ModelSource['relations'],
    attributes, boxes, grids,
    heightShift: -(model.getCoordinates()[1] ?? 0),
  };
}
