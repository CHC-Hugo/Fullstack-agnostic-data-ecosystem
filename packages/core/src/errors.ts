import type { CoreDataError } from './types.js';

export function invalidField(
  code: string, message: string, raw: unknown, keys: PropertyKey[], expected?: string,
): CoreDataError {
  let value = raw;
  let path = '$';
  for (const key of keys) {
    path += typeof key === 'number' ? `[${key}]`
      : /^[a-zA-Z_$][\w$]*$/.test(String(key)) ? '.' + String(key) : '[' + JSON.stringify(String(key)) + ']';
    value = value && typeof value === 'object' && Object.hasOwn(value, key)
      ? (value as Record<PropertyKey, unknown>)[key] : undefined;
  }
  const actual = value === undefined ? 'missing' : value === null ? 'null'
    : Array.isArray(value) ? 'array' : typeof value;
  const help = expected
    ? `Return ${path} as ${expected} from the provider before mapping the entity.`
    : `Check the validation rule for ${path} against the provider response.`;
  return { code, message, path, expected, actual, help };
}

export function createError(code: string, message: string, cause?: unknown): CoreDataError {
  return { code, message, cause };
}

export function normalizeError(err: unknown): CoreDataError {
  if (isCoreDataError(err)) return err;
  if (err instanceof Error) {
    return createError('UNKNOWN', err.message, err);
  }
  return createError('UNKNOWN', 'An unexpected error occurred', err);
}

function isCoreDataError(err: unknown): err is CoreDataError {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    'message' in err &&
    typeof (err as CoreDataError).code === 'string' &&
    typeof (err as CoreDataError).message === 'string'
  );
}
