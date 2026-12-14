import { invalidField } from './errors.js';
import type { UserEntityRaw } from './types.js';

const properties = {
  id: { type: 'string' },
  user_name: { type: 'string' },
  email_address: { type: 'string' },
} as const;
const required = Object.keys(properties) as (keyof typeof properties)[];
export const userRawSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: 'object', properties, required, title: 'UserEntityRaw',
};

export function parseRawUser(raw: unknown): UserEntityRaw {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw invalidField('INVALID_USER_RAW', 'UserEntityRaw must be an object', raw, [], 'object');
  }
  const record = raw as Record<string, unknown>;
  for (const key of required) {
    if (!Object.hasOwn(raw, key) || typeof record[key] !== properties[key].type) {
      throw invalidField('INVALID_USER_RAW', `UserEntityRaw.${key} must be a string`, raw, [key], 'string');
    }
  }
  return raw as UserEntityRaw;
}
