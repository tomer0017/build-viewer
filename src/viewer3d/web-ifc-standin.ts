// See parserOnlyInWorker in vite.config.ts. Only the import worker parses IFC.
export class IfcAPI {
  constructor() { throw new Error('IFC files are parsed in the import worker'); }
}
export const LogLevel = { LOG_LEVEL_OFF: 6 } as const;
