import path from 'node:path';
import { IfcImporter, SingleThreadedFragmentsModel } from '@thatopen/fragments';
import { IFCCONVERSIONBASEDUNIT } from 'web-ifc';
import { platformIfc, type PlatformOptions } from '../../scripts/sample/platform.ts';
import { buildIndex } from '../../src/domain/build-index.ts';
import { ModelData } from '../../src/domain/model.ts';
import { readSource } from '../../src/import/fragments-source.ts';

const WASM = path.resolve(import.meta.dirname, '../../node_modules/web-ifc') + '/';

/** Runs the real converter and the real index over an invented model: the same steps as the import worker. */
export async function convert(ifc: string): Promise<ModelData> {
  const importer = new IfcImporter();
  importer.wasm = { path: WASM, absolute: true };
  importer.parseOnce = true;
  importer.classes.abstract.add(IFCCONVERSIONBASEDUNIT);
  const fragments = await importer.process({ bytes: new TextEncoder().encode(ifc) });
  return new ModelData(buildIndex(readSource(new SingleThreadedFragmentsModel('test', fragments))));
}

const made = new Map<string, Promise<ModelData>>();
export function sampleModel(options: PlatformOptions = {}): Promise<ModelData> {
  const key = JSON.stringify(options);
  if (!made.has(key)) made.set(key, convert(platformIfc(options)));
  return made.get(key)!;
}
