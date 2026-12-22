/** Every problem a person can meet has a code, a plain sentence in each language, and nothing else. */
export const ERROR_CODES = [
  'unsupported_type', 'empty_file', 'too_large', 'not_ifc', 'ifc_truncated', 'ifc_schema', 'ifc_no_geometry', 'conversion_failed', 'out_of_memory',
  'zip_invalid', 'zip_no_ifc', 'zip_too_large', 'pdf_invalid', 'pdf_password', 'dwg_invalid',
  'storage_full', 'storage_failed', 'file_missing', 'graphics_unavailable', 'cancelled', 'unknown',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export class AppError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'AppError';
    this.code = code;
  }
}

export function errorCode(error: unknown): ErrorCode {
  if (error instanceof AppError) return error.code;
  const name = (error as { name?: string } | null)?.name ?? '';
  const message = String((error as { message?: string } | null)?.message ?? error);
  if (name === 'QuotaExceededError' || /quota/i.test(message)) return 'storage_full';
  if (name === 'AbortError') return 'cancelled';
  if (/out of memory|memory access out of bounds|allocation failed|cannot enlarge memory|array buffer allocation/i.test(message)) return 'out_of_memory';
  return 'unknown';
}
