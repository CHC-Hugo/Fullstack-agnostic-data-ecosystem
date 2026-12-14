import { jsonPath } from './diagnostics.mjs';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';

// Only accept shapes whose changes we can classify. Unknown keywords require review.
const annotations = {
  $schema: z.literal('https://json-schema.org/draft/2020-12/schema').optional(),
  title: z.string().optional(),
  description: z.string().optional(),
};
const node = z.lazy(() => z.discriminatedUnion('type', [
  z.strictObject({
    ...annotations,
    type: z.literal('object'),
    properties: z.record(z.string(), node),
    required: z.array(z.string()).default([]),
    additionalProperties: z.boolean().default(true),
  }).refine(({ properties, required }) =>
    required.length === new Set(required).size && required.every(k => Object.hasOwn(properties, k)),
  'Expected distinct required keys declared in properties'),
  z.strictObject({ ...annotations, type: z.literal('array'), items: node }),
  z.strictObject({
    ...annotations, type: z.enum(['integer', 'number']),
    minimum: z.number().optional(), maximum: z.number().optional(),
  }).refine(({ type, minimum, maximum }) => {
    if (minimum === undefined || maximum === undefined) return true;
    return type === 'integer' ? Math.ceil(minimum) <= Math.floor(maximum) : minimum <= maximum;
  }, 'Numeric range allows no values'),
  z.strictObject({
    ...annotations, type: z.literal('string'),
    enum: z.array(z.string()).min(1).transform(values => new Set(values)).optional(),
  }),
  z.strictObject({ ...annotations, type: z.enum(['null', 'boolean']) }),
]));


function parse(input, source) {
  const result = node.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw Object.assign(new Error(issue.message), {
    code: 'FAE100', path: jsonPath(issue.path), ...source?.location(issue.path),
    help: 'Review this schema manually. Unsupported keywords cannot be certified compatible.',
  });
}

export function compareSchemas(before, after, source, reference) {
  const diagnostics = [];
  function compare(a, b, path, keys) {
    function fail(code, message, expected, actual, help, field = [], target = path) {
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
    if (a.type === 'array') {
      compare(a.items, b.items, path + '[]', [...keys, 'items']);
      return;
    }
    for (const key of ['minimum', 'maximum', 'enum', 'additionalProperties']) {
      if (!isDeepStrictEqual(a[key], b[key])) {
        const format = v => v instanceof Set ? JSON.stringify([...v]) : String(v ?? 'unset');
        fail('FAE102', key + ' changed', format(a[key]), format(b[key]),
          'Keep the original constraint until both versions can accept the new range.', [key]);
      }
    }
    if (a.type !== 'object') return;
    for (const [key, field] of Object.entries(a.properties)) {
      const name = path + jsonPath([key]).slice(1);
      if (!Object.hasOwn(b.properties, key)) {
        fail('FAE103', 'Field removed', field.type, 'missing',
          'Restore ' + key + ' during the migration. Emit old and new fields together.', ['properties'], name);
        continue;
      }
      if (a.required.includes(key) !== b.required.includes(key)) {
        const rule = obj => obj.required.includes(key) ? 'required' : 'optional';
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
  compare(parse(before, reference), parse(after, source), '$', []);
  return { status: diagnostics.length ? 'breaking' : 'compatible', diagnostics };
}
