/** Limits keep a damaged or hostile file from taking the device down with it. */
export const LIMITS = {
  /** A larger IFC would not fit in the memory a browser tab gets, on any device. */
  ifcBytes: 700 * 1024 * 1024,
  pdfBytes: 400 * 1024 * 1024,
  dwgBytes: 200 * 1024 * 1024,
  /** IFC is text and usually shrinks 5 to 15 times. Far beyond that is not a model. */
  zipRatio: 120,
  zipEntries: 2000,
  filesPerImport: 200,
} as const;
