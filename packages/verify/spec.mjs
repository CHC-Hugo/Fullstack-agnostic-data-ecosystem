import { z } from 'zod';
import { jsonPath } from './diagnostics.mjs';

const step = z.strictObject({
  action: z.string().min(1),
  input: z.json().optional(),
  expect: z.record(z.string(), z.json()).meta({ minProperties: 1 }),
});

export const behaviorSpec = z.strictObject({
  version: z.literal(1),
  scenario: z.string().min(1),
  steps: z.array(step).min(1),
  // Explicit source and destination keys for a single object. No expressions or wildcard writes.
  aliases: z.array(z.strictObject({
    parent: z.array(z.string()),
    from: z.string().min(1),
    to: z.string().min(1),
  })).optional(),
});

export function parseSpec(input, source) {
  const result = behaviorSpec.safeParse(input);
  if (result.success) {
    for (const [index, { expect }] of result.data.steps.entries()) {
      if (Object.keys(expect).length === 0) {
        const keys = ['steps', index, 'expect'];
        throw Object.assign(new Error('Empty expectation'), {
          code: 'FAE002', path: jsonPath(keys), ...source?.location(keys),
          help: 'Specify at least one observable field, for example status.',
        });
      }
    }
    return result.data;
  }
  const issue = result.error.issues[0];
  throw Object.assign(new Error(issue.message), {
    code: 'FAE002', path: jsonPath(issue.path), ...source?.location(issue.path),
    help: 'Use version 1 with a scenario and ordered steps containing action and expect.',
  });
}
