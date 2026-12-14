import { jsonPath, type Source, type Keys, type Diagnostic } from './diagnostics.js';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';

// Only accept shapes whose changes we can classify. Unknown keywords require review.
const annotations = {
  $schema: z.literal('https://json-schema.org/draft/2020-12/schema').optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  default: z.json().optional(),
  'x-fae-relation': z.enum(['one', 'many']).optional(),
};
export type Schema = { 'x-fae-relation'?: 'one' | 'many'; default?: unknown; title?: string; description?: string } & (
  | { type: 'object'; properties: Record<string, Schema>; required: string[]; additionalProperties: boolean }
  | { type: 'array'; items: Schema; minItems?: number; maxItems?: number }
  | { type: 'anyOf' | 'oneOf'; variants: Schema[] }
  | { type: 'number' | 'integer'; minimum?: number; maximum?: number }
  | { type: 'string'; format?: string; pattern?: string; enum?: Set<string>; minLength?: number; maxLength?: number }
  | { type: 'boolean' | 'null' }
);
const node: z.ZodType<Schema> = z.lazy(() => z.discriminatedUnion('type', [
  z.strictObject({
    ...annotations,
    type: z.literal('object'),
    properties: z.record(z.string(), node),
    required: z.array(z.string()).default([]),
    additionalProperties: z.boolean().default(true),
  }).refine(({ properties, required }) =>
    required.length === new Set(required).size && required.every(k => Object.hasOwn(properties, k)),
  'Expected distinct required keys declared in properties'),
  z.strictObject({ ...annotations, type: z.literal('array'), items: node,
    minItems: z.int().nonnegative().optional(), maxItems: z.int().nonnegative().optional(),
  }).refine(v => (v.minItems ?? 0) <= (v.maxItems ?? Infinity)),
  z.strictObject({ ...annotations, type: z.enum(['anyOf', 'oneOf']), variants: z.array(node).min(1) }),
  z.strictObject({
    ...annotations, type: z.enum(['integer', 'number']),
    minimum: z.number().optional(), maximum: z.number().optional(),
  }).refine(({ type, minimum, maximum }) => {
    if (minimum === undefined || maximum === undefined) return true;
    return type === 'integer' ? Math.ceil(minimum) <= Math.floor(maximum) : minimum <= maximum;
  }, 'Numeric range allows no values'),
  z.strictObject({
    ...annotations, type: z.literal('string'),
    format: z.string().min(1).optional(),
    pattern: z.string().refine(p => { try { new RegExp(p, 'u'); return true; } catch { return false; } }).optional(),
    minLength: z.int().nonnegative().optional(), maxLength: z.int().nonnegative().optional(),
    enum: z.array(z.string()).min(1).transform(values => new Set(values)).optional(),
  }).refine(v => (v.minLength ?? 0) <= (v.maxLength ?? Infinity)),
  z.strictObject({ ...annotations, type: z.enum(['null', 'boolean']) }),
]));


export function parseSchema(input: unknown, source?: Source) {
  let budget = 10000;
  function expand(value: unknown, path: Keys = [], stack = new Set<string>()): Record<string, unknown> {
    function review(message: string): never {
      throw Object.assign(new Error(message), { code: 'FAE100', path: jsonPath(path),
        ...source?.location(path), help: 'Use an acyclic local definition and supported JSON Schema keywords.' });
    }
    if (--budget < 0 || path.length > 128 || stack.size > 64) review('Schema expansion limit exceeded');
    if (!value || typeof value !== 'object' || Array.isArray(value)) review('Expected a schema object');
    const copy: Record<string, unknown> = { ...value };
    if (!path.length) delete copy.$defs;
    if ('$ref' in copy) {
      const ref = copy.$ref;
      if (typeof ref !== 'string' || !ref.startsWith('#/$defs/') || stack.has(ref) ||
          Object.keys(copy).some(k => !['$schema', '$ref', 'title', 'description'].includes(k))) review('Unsupported reference');
      const parts = ref.slice(2).split('/').map(s => s.replaceAll('~1', '/').replaceAll('~0', '~'));
      let target = input;
      for (const key of parts) {
        if (!target || !Object.hasOwn(target, key)) review('Missing local definition');
        target = (target as Record<string, unknown>)[key];
      }
      return expand(target, parts, new Set([...stack, ref]));
    }
    if (copy.type === 'anyOf' || copy.type === 'oneOf') review('Invalid schema type');
    if (Array.isArray(copy.type)) {
      if (new Set(copy.type).size !== copy.type.length || copy.anyOf || copy.oneOf) review('Ambiguous type list');
      copy.anyOf = copy.type.map(type => ({ type }));
      delete copy.type;
    }
    for (const key of ['anyOf', 'oneOf']) {
      if (!(key in copy)) continue;
      if ('type' in copy || 'variants' in copy || !Array.isArray(copy[key])) review('Unsupported union');
      copy.type = key;
      copy.variants = copy[key].map((v, i) => expand(v, [...path, key, i], stack));
      delete copy[key];
    }
    if (copy.type === 'array') copy.items = expand(copy.items, [...path, 'items'], stack);
    if (copy.type === 'object' && copy.properties) {
      copy.properties = Object.fromEntries(Object.entries(copy.properties).map(([key, v]) => {
        if (key === '__proto__') review('Reserved field name');
        return [key, expand(v, [...path, 'properties', key], stack)];
      }));
    }
    return copy;
  }
  const result = node.safeParse(expand(input));
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw Object.assign(new Error(issue.message), {
    code: 'FAE100', path: jsonPath(issue.path as Keys), ...source?.location(issue.path as Keys),
    help: 'Review this schema manually. Unsupported keywords cannot be certified compatible.',
  });
}

export function compareSchemas(before: unknown, after: unknown, source?: Source, reference?: Source) {
  return compareParsed(parseSchema(before, reference), parseSchema(after, source), source);
}

export function compareParsed(before: Schema, after: Schema, source?: Source) {
  const diagnostics: (Diagnostic & { path: string; help: string })[] = [];
  function compare(a: Schema, b: Schema, path: string, keys: Keys): void {
    function fail(code: string, message: string, expected: string, actual: string, help: string, field: Keys = [], target = path) {
      diagnostics.push({
        code, message, path: target, ...source?.location([...keys, ...field]),
        expected, actual, help,
      });
    }
    if (a.type !== b.type) {
      fail('FAE101', 'Field type changed', a.type, b.type,
        'Keep the previous type or add a versioned field and migrate consumers first.', ['type']);
      return;
    }
    for (const key of ['minimum', 'maximum', 'enum', 'additionalProperties', 'format', 'pattern',
      'minLength', 'maxLength', 'minItems', 'maxItems', 'default', 'x-fae-relation']) {
      if (!isDeepStrictEqual(Reflect.get(a, key), Reflect.get(b, key))) {
        const format = (v: unknown) => v === undefined ? 'unset' : JSON.stringify(v instanceof Set ? [...v] : v);
        fail('FAE102', key + ' changed', format(Reflect.get(a, key)), format(Reflect.get(b, key)),
          'Keep the original rule until both versions can accept the new contract.', [key]);
      }
    }
    if ('variants' in a && 'variants' in b) {
      if (!isDeepStrictEqual(a.variants, b.variants)) fail('FAE106', 'Union alternatives changed',
        'previous alternatives', 'different alternatives', 'Review each union branch before deploying.', [a.type]);
      return;
    }
    if (a.type === 'array' && b.type === 'array') return compare(a.items, b.items, path + '[]', [...keys, 'items']);
    if (a.type !== 'object' || b.type !== 'object') return;
    for (const [key, field] of Object.entries(a.properties)) {
      const name = path + jsonPath([key]).slice(1);
      if (!Object.hasOwn(b.properties, key)) {
        fail('FAE103', 'Field removed', field.type, 'missing',
          'Restore ' + key + ' during the migration. Emit old and new fields together.', ['properties'], name);
        continue;
      }
      if (a.required.includes(key) !== b.required.includes(key)) {
        const rule = (obj: { required: string[] }) => obj.required.includes(key) ? 'required' : 'optional';
        fail('FAE104', 'Required status changed', rule(a), rule(b),
          'Keep the previous presence rule until older clients are retired.', ['properties', key], name);
      }
      compare(field, b.properties[key], name, [...keys, 'properties', key]);
    }
    for (const key of Object.keys(b.properties)) {
      if (Object.hasOwn(a.properties, key)) continue;
      if (b.required.includes(key) || !a.additionalProperties) {
        fail('FAE105', 'Incompatible new field', a.additionalProperties ? 'optional' : 'absent',
          b.required.includes(key) ? 'required' : 'optional',
          a.additionalProperties ? 'Make the new field optional during rollout.' : 'Version the closed object before adding fields.',
          ['properties', key], path + jsonPath([key]).slice(1));
      }
    }
  }
  compare(before, after, '$', []);
  return { status: diagnostics.length ? 'breaking' : 'compatible', diagnostics } as const;
}
