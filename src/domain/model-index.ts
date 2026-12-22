import type { ModelUnits } from './units.ts';

/** Raise this when the stored shape or its meaning changes: models are then re-read from the original file. */
export const INDEX_VERSION = 1;

export const ROLES = [
  'assembly', 'beam', 'column', 'brace', 'plate', 'fitting', 'fastener', 'grating', 'railing', 'stair', 'slab', 'wall', 'footing', 'other',
] as const;
export type Role = (typeof ROLES)[number];

export const FLAG = {
  /** The element has its own shape in the model. */
  geometry: 1,
  /** A bolt-sized connector that Quick View leaves out. */
  small: 2,
  /** Top and bottom elevations were measured from the shape, not written in the model. */
  measuredElevation: 4,
  /** An assembly showing the profile, material and length of its main part. */
  fromMainPart: 8,
} as const;

/** Columns holding positions in the string table. 0 always means "not given". */
export const TEXT_COLUMNS = [
  'ifcClass', 'partMark', 'asmMark', 'tag', 'name', 'profile', 'material', 'grade', 'position', 'top', 'bottom', 'phase',
] as const;
export type TextColumn = (typeof TEXT_COLUMNS)[number];

export const NUMBER_COLUMNS = ['length', 'width', 'height', 'weight'] as const;
export type NumberColumn = (typeof NUMBER_COLUMNS)[number];

export interface Level {
  /** Metres, in the elevation system the model writes in its properties. */
  elevation: number;
  /** The same height in 3D space. */
  y: number;
  /** The name people know it by: from the storey, from the drawing grid, or the elevation itself. */
  label: string;
  source: 'storey' | 'grid' | 'steel';
}

/**
 * Everything the app needs to know about a model without opening the IFC again.
 * Columns instead of objects: 30,000 elements stay small in memory and in storage.
 */
export interface StoredIndex {
  version: number;
  schema: string;
  application: string;
  projectName: string | null;
  units: ModelUnits;
  /** Metres to add to a height in 3D space to get the elevation written in the model. */
  elevationOffset: number;
  count: number;
  strings: string[];
  guids: string[];
  id: Uint32Array;
  /** Row of the parent assembly, or -1. */
  parent: Int32Array;
  role: Uint8Array;
  flags: Uint8Array;
  text: Record<TextColumn, Uint32Array>;
  num: Record<NumberColumn, Float64Array>;
  /** minX, minY, minZ, maxX, maxY, maxZ per row, in metres. */
  box: Float32Array;
  /** Other searchable values: row r owns extra[extraStart[r] .. extraStart[r + 1]]. */
  extraStart: Uint32Array;
  extra: Uint32Array;
  levels: Level[];
}
