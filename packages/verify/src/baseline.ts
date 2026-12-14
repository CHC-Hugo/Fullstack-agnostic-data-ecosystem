import { fork } from 'node:child_process';
import { evidenceJSON } from './evidence.js';
import { writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { behaviorSpec, parseSpec } from './spec.js';
import { verify, type Observation } from './index.js';

const label = z.string().min(1);
const field = z.string().regex(/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/)
  .refine(path => !path.split('.').some(key =>
    /^(?:__proto__|constructor|prototype)$|password|token|secret|authorization|cookie|api[_-]?key/i.test(key)));
const actions = z.strictObject({
  scenario: label, fixture: label, revision: label,
  steps: z.array(z.strictObject({
    action: label, input: z.json().optional(),
    observe: z.array(field).min(1).refine(paths => new Set(paths).size === paths.length &&
      !paths.some(path => paths.some(other => other.startsWith(path + '.')))),
  })).min(1),
});
export type Actions = z.infer<typeof actions>;

function replay(adapter: string, steps: Actions['steps'], comparing = false): Promise<Observation[]> {
  return new Promise((resolve, reject) => {
    const child = fork(new URL('./baseline-worker.js', import.meta.url), [], {
      serialization: 'advanced',
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'], execArgv: [], timeout: 15000, killSignal: 'SIGKILL',
    });
    let result: Observation[] | undefined;
    child.on('message', message => {
      if (Array.isArray(message)) result = message;
    });
    child.once('error', reject);
    child.once('close', code => {
      if (code === 0 && result?.length === steps.length) resolve(result);
      else reject(new Error('Replay incomplete. Check adapter, fixture and selected scalar fields.'));
    });
    child.send({ adapter, steps, comparing });
  });
}

export async function captureDraft(input: unknown, adapter: string, file: string) {
  const plan = actions.safeParse(input);
  if (!plan.success) throw new Error('Invalid actions or unsafe observation paths');
  const { steps, scenario, revision, fixture } = plan.data;
  const first = await replay(adapter, steps);
  const second = await replay(adapter, steps);
  if (!isDeepStrictEqual(first, second)) throw new Error('Unstable observations. Review the fixture.');
  const spec = parseSpec({ version: 1, scenario, steps: steps.map(({ action, input }, i) =>
    ({ action, input, expect: first[i].state })) });
  const draft = { status: 'draft', adapter, revision, fixture, spec };
  await writeFile(file, evidenceJSON(draft) + '\n', { flag: 'wx', mode: 0o600 });
  return { status: draft.status, scenario, file };
}

function leaves(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object') return [prefix];
  if (Array.isArray(value) || !Object.keys(value).length) throw new Error('Expected scalar leaves');
  return Object.entries(value).flatMap(([key, child]) => {
    if (key.includes('.') || !field.safeParse(key).success) throw new Error('Invalid reviewed field');
    return leaves(child, prefix ? prefix + '.' + key : key);
  });
}

export function reviewedBaseline(input: unknown) {
  const record = z.strictObject({
    status: z.literal('reviewed'), adapter: label, fixture: label, revision: label, spec: behaviorSpec,
  }).safeParse(input);
  if (!record.success) throw new Error('Expected a reviewed baseline with a valid behavior specification');
  return record.data;
}

export async function comparePair(input: unknown, oldAdapter: string, newAdapter: string) {
  return (await observePair(reviewedBaseline(input), oldAdapter, newAdapter)).report;
}

export async function observePair(record: ReturnType<typeof reviewedBaseline>, oldAdapter: string, newAdapter: string) {
  const { spec, fixture, revision } = record;
  const steps = spec.steps.map(({ action, input, expect }) => ({ action, input, observe: leaves(expect) }));
  const before = await replay(oldAdapter, steps, true);
  const after = await replay(newAdapter, steps, true);
  const reference = verify(spec, before);
  const candidate = verify(spec, after);
  const differences = verify({
    ...spec, steps: spec.steps.map((step, i) => ({ ...step, expect: before[i].state })),
  }, after, { exact: true });
  const report = {
    status: reference.passed && candidate.passed && differences.passed ? 'passed' : 'failed',
    fixture, revision, reference, candidate, differences,
  };
  return { before, after, report };
}
