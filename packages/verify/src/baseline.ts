import { fork } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { parseSpec } from './spec.js';
import type { Observation } from './index.js';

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

function replay(adapter: string, steps: Actions['steps']): Promise<Observation[]> {
  return new Promise((resolve, reject) => {
    const child = fork(new URL('./baseline-worker.js', import.meta.url), [], {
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
    child.send({ adapter, steps });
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
  await writeFile(file, JSON.stringify(draft, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  return { status: draft.status, scenario, file };
}
