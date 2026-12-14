import { readFile } from 'node:fs/promises';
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

async function load(file) {
  const text = file === '-' ? await readStdin() : await readFile(file, 'utf8');
  const raw = JSON.parse(text, (key, value) => {
    // Zod records omit this key, which could hide a changed property.
    if (key === '__proto__') throw new Error(`${file}: unsupported property __proto__`);
    return value;
  });
  const result = node.safeParse(raw);
  if (!result.success) {
    const problem = result.error.issues[0];
    throw new Error(`${file} at ${problem.path.join('.') || '$'}: ${problem.message}`);
  }
  return result.data;
}

async function readStdin() {
  let input = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) input += chunk;
  return input;
}

// Rolling deployments may pair either producer with either consumer.
function compare(before, after, path, changes) {
  if (before.type !== after.type) {
    changes.push(`${path}: ${before.type} -> ${after.type}`);
    return;
  }
  if (before.type === 'array') {
    compare(before.items, after.items, path + '[]', changes);
    return;
  }
  if (before.type !== 'object') {
    for (const key of ['minimum', 'maximum', 'enum']) {
      if (!isDeepStrictEqual(before[key], after[key])) changes.push(`${path}: changed ${key}`);
    }
    return;
  }
  if (before.additionalProperties !== after.additionalProperties) {
    changes.push(`${path}: changed additionalProperties`);
  }
  for (const [key, field] of Object.entries(before.properties)) {
    const location = `${path}.${key}`;
    if (!Object.hasOwn(after.properties, key)) {
      changes.push(`${location}: removed field`);
      continue;
    }
    if (before.required.includes(key) !== after.required.includes(key)) {
      changes.push(`${location}: now ${after.required.includes(key) ? 'required' : 'optional'}`);
    }
    compare(field, after.properties[key], location, changes);
  }
  for (const key of Object.keys(after.properties)) {
    if (Object.hasOwn(before.properties, key)) continue;
    if (after.required.includes(key)) changes.push(`${path}.${key}: new required field`);
    else if (!before.additionalProperties) changes.push(`${path}.${key}: old schema forbids extra fields`);
  }
}

try {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] === '-') throw new Error('Usage: npm run contract:diff -- baseline.json candidate.json');
  const [before, after] = await Promise.all(args.map(load));
  const changes = [];
  compare(before, after, '$', changes);
  if (changes.length) {
    for (const change of changes) console.error('BREAKING', change);
    process.exitCode = 1;
  } else {
    console.log('PASS', args[1]);
  }
} catch (error) {
  console.error('REVIEW', error.message);
  process.exitCode = 2;
}
