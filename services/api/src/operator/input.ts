import { ApiError } from '../common/api-error';

/** Small request-body validators shared by the operator services. */
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const STREAM_RE = /^[A-Za-z0-9._:-]{1,128}$/;

export function text(v: unknown, field: string, max: number, required = true): string | null {
  if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) {
    if (required) throw ApiError.unprocessable('INVALID_INPUT', `${field} is required`);
    return null;
  }
  if (typeof v !== 'string' || v.length > max) throw ApiError.unprocessable('INVALID_INPUT', `${field} must be text up to ${max} characters`);
  return v.trim();
}
export function uuid(v: unknown, field: string): string {
  if (typeof v !== 'string' || !UUID_RE.test(v)) throw ApiError.unprocessable('INVALID_INPUT', `${field} must be an id`);
  return v.toLowerCase();
}
export function body(b: unknown): Record<string, unknown> {
  return typeof b === 'object' && b !== null && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
}
export function forbidden(msg = 'Not allowed for your role'): never {
  throw new ApiError(403, 'FORBIDDEN', msg);
}
