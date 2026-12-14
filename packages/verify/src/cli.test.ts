import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// The CLI runs from the built package, like an installed copy. CI builds before `npm test`.
const root = fileURLToPath(new URL('../../../', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'fae-cli-test-'));
const tmp = (name: string) => join(dir, name);
const env = { ...process.env, EXAMPLE_MAPPING: '' };

function run(bin: 'cli.mjs' | 'fae.mjs', ...args: string[]) {
  const result = spawnSync(process.execPath, ['packages/verify/' + bin, ...args],
    { cwd: root, encoding: 'utf8', env, timeout: 60000 });
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}
const verifyCli = (...args: string[]) => run('cli.mjs', ...args);
const fae = (...args: string[]) => run('fae.mjs', ...args);
const json = (text: string) => JSON.parse(text);

beforeAll(() => {
  if (!existsSync(join(root, 'packages/verify/dist/cli.js'))) {
    throw new Error('Build @faehq/verify first: npm run build');
  }
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const spec = 'contracts/behavior/switch-user.json';
const external = 'examples/external/adapter.mjs';

describe('fae-verify', () => {
  it('pages individual diagnostics without hiding later drift or invalid evidence', () => {
    const file = tmp('page.json');
    const rows = json(readFileSync('examples/behavior/reference.json', 'utf8'));
    for (const row of rows) row.state = {};
    writeFileSync(file, JSON.stringify(rows));
    const args = ['--spec', spec, '--trace', file, '--json'];
    const all = json(verifyCli(...args).stdout).diagnostics;
    expect(all.length).toBeGreaterThan(5);
    for (const offset of [0, 3, all.length]) {
      const result = verifyCli(...args, '--batch-size', '1', '--limit', '3', '--offset', String(offset));
      expect(result.code).toBe(1);
      expect(json(result.stdout)).toMatchObject({ passed: false, diagnostics: all.slice(offset, offset + 3),
        page: { offset, limit: 3, total: all.length, hasMore: offset + 3 < all.length } });
    }
    expect(verifyCli(...args, '--limit', '-1').code).toBe(2);
    writeFileSync(file, JSON.stringify([...rows, {}]));
    expect(verifyCli(...args, '--limit', '1').code).toBe(2);
  });
  it('compares exact baselines across batches and rejects incomplete or failing references', () => {
    const baseline = 'examples/behavior/reference.json';
    const file = tmp('extra.json');
    const rows = json(readFileSync(baseline, 'utf8'));
    rows[3].state.extra = 1;
    rows.push(rows[0]);
    writeFileSync(file, JSON.stringify(rows));
    const args = ['--spec', spec, '--trace', file, '--baseline', baseline, '--json'];
    const result = verifyCli(...args, '--batch-size', '2');
    expect(result.code).toBe(1);
    expect(json(result.stdout)).toEqual(json(verifyCli(...args).stdout));
    for (const ref of [file, 'examples/behavior/stale.json']) {
      expect(verifyCli('--spec', spec, '--trace', baseline, '--baseline', ref, '--stream').code).toBe(2);
    }
    expect(verifyCli(...args, '--batch-size', '0').code).toBe(2);
  });
  it('streams UTF-8 traces with global coordinates and checks the end of the array', () => {
    const file = tmp('stream.json');
    const args = ['--spec', spec, '--trace', file, '--json'];
    const text = readFileSync('examples/behavior/stale.json', 'utf8')
      .replace('{', '{"meta":"' + '茶'.repeat(30000) + '},\\"[",');
    writeFileSync(file, text);
    const result = verifyCli(...args, '--stream');
    expect(result.code).toBe(1);
    expect(json(result.stdout)).toEqual(json(verifyCli(...args).stdout));
    for (const malformed of [text + '{}', text.trimEnd().slice(0, -1) + ',]', text.slice(0, -10)]) {
      writeFileSync(file, malformed);
      expect(verifyCli(...args, '--stream').code).toBe(2);
    }
  });
  it('exits 0 for a passing trace', () => {
    const { code, stdout } = verifyCli('--spec', spec, '--trace', 'examples/behavior/reference.json');
    expect(code).toBe(0);
    expect(stdout.trim()).toBe('PASS switch-user (5 steps)');
  });

  it('exits 1 for drift and points at the source location', () => {
    const { code, stderr } = verifyCli('--spec', spec, '--trace', 'examples/behavior/stale.json');
    expect(code).toBe(1);
    expect(stderr).toContain('error[FAE202]: Behavior differs from switch-user');
    expect(stderr).toContain('--> examples/behavior/stale.json:4:50');
  });

  it('prints a machine-readable report with --json', () => {
    const { code, stdout } = verifyCli('--spec', spec, '--trace', 'examples/behavior/stale.json', '--json');
    expect(code).toBe(1);
    expect(json(stdout)).toMatchObject({
      scenario: 'switch-user', passed: false,
      diagnostics: [{ code: 'FAE202', step: 3, path: '$[2].state.data' }],
    });
  });

  it('exits 2 for usage errors, malformed files and incomplete traces', () => {
    expect(verifyCli('--spec', spec).code).toBe(2);
    writeFileSync(tmp('broken.json'), '[{"action": }]');
    const broken = verifyCli('--spec', spec, '--trace', tmp('broken.json'), '--json');
    expect(broken.code).toBe(2);
    expect(json(broken.stdout).diagnostics[0]).toMatchObject({ code: 'FAE001', line: 1, column: 13 });
    const reference = json(readFileSync(join(root, 'examples/behavior/reference.json'), 'utf8'));
    writeFileSync(tmp('short.json'), JSON.stringify(reference.slice(0, 2)));
    expect(verifyCli('--spec', spec, '--trace', tmp('short.json')).code).toBe(2);
  });

  it('records a new trace but never overwrites an existing file', () => {
    const record = tmp('recorded.json');
    expect(verifyCli('--spec', spec, '--trace', 'examples/behavior/reference.json', '--record', record).code).toBe(0);
    const saved = readFileSync(record, 'utf8');
    expect(json(saved)).toHaveLength(5);
    expect(verifyCli('--spec', spec, '--trace', 'examples/behavior/stale.json', '--record', record).code).toBe(2);
    expect(readFileSync(record, 'utf8')).toBe(saved);
  });

  it('proposes a verified mapping for a renamed field and replays it', () => {
    expect(verifyCli('--spec', spec, '--adapter', external).code).toBe(1);
    const mapping = tmp('rename.json');
    const repaired = verifyCli('--spec', spec, '--adapter', external, '--repair', mapping, '--json');
    expect(repaired.code).toBe(0);
    expect(json(repaired.stdout).repair.mapping).toEqual([{ parent: ['data'], from: 'email_address', to: 'email' }]);
    expect(verifyCli('--spec', spec, '--adapter', external, '--mapping', mapping).code).toBe(0);
    expect(verifyCli('--spec', spec, '--adapter', external, '--repair', mapping).code).toBe(2);
  });
});

describe('fae', () => {
  it('reuses only passing suite cases with identical spec, baseline and trace bytes', () => {
    const suite = tmp('suite.json');
    const baseline = readFileSync('examples/behavior/reference.json', 'utf8');
    const cases = ['a', 'b'].map(id => ({ id, spec: id + '-spec.json', trace: id + '.json', baseline: 'base.json' }));
    for (const item of cases) {
      writeFileSync(tmp(item.spec), readFileSync(spec));
      writeFileSync(tmp(item.trace), baseline);
    }
    writeFileSync(tmp('base.json'), baseline);
    writeFileSync(suite, JSON.stringify(cases));
    const check = (code: number) => {
      const run = fae('verify', 'suite', suite, '--cache-dir', tmp('cache'));
      expect(run.code, run.stderr).toBe(code);
      return json(run.stdout).checks.map((item: { reused: boolean }) => item.reused);
    };
    expect(check(0)).toEqual([false, false]);
    expect(check(0)).toEqual([true, true]);
    writeFileSync(tmp('a-spec.json'), readFileSync(spec, 'utf8') + ' ');
    expect(check(0)).toEqual([false, true]);
    writeFileSync(tmp('a.json'), readFileSync('examples/behavior/stale.json'));
    expect(check(1)).toEqual([false, true]);
    expect(check(1)).toEqual([false, true]);
    writeFileSync(tmp('base.json'), baseline + ' ');
    expect(check(1)).toEqual([false, false]);
    writeFileSync(tmp('b.json'), '[');
    expect(check(2)).toEqual([false, false]);
  }, 15000);
  it('exits 0 for an unchanged contract and 1 for a breaking one with its replays', () => {
    const v1 = 'contracts/order.v1.json';
    expect(fae('migrate', 'plan', v1, v1).code).toBe(0);
    const breaking = json(readFileSync(join(root, v1), 'utf8'));
    breaking.properties.items.items.properties.cents.type = 'string';
    writeFileSync(tmp('order-breaking.json'), JSON.stringify(breaking));
    const { code, stdout } = fae('migrate', 'plan', v1, tmp('order-breaking.json'), 'examples/consumers.json');
    expect(code).toBe(1);
    expect(json(stdout)).toMatchObject({ status: 'breaking', replay: ['order-total'] });
  });

  it('generates transport models into a new directory only', () => {
    const out = tmp('models');
    const { code, stdout } = fae('generate', 'contracts/order.v1.json', 'Order', out);
    expect(code).toBe(0);
    expect(json(stdout)).toEqual(['Order.ts', 'Order.py', 'Order.cs', 'Order.java', 'openapi.json']);
    expect(readdirSync(out).sort()).toEqual(['Order.cs', 'Order.java', 'Order.py', 'Order.ts', 'openapi.json']);
    expect(fae('generate', 'contracts/order.v1.json', 'Order', out).code).toBe(2);
  });

  it('captures a draft baseline without sensitive fields and never overwrites it', () => {
    const draft = tmp('draft.json');
    const actions = 'examples/behavior/switch-user.actions.json';
    expect(fae('baseline', 'capture', actions, external, draft).code).toBe(0);
    const text = readFileSync(draft, 'utf8');
    expect(json(text)).toMatchObject({ status: 'draft', spec: { scenario: 'switch-user' } });
    expect(text).not.toMatch(/email|@example\.com/);
    expect(fae('baseline', 'capture', actions, external, draft).code).toBe(2);
    expect(readFileSync(draft, 'utf8')).toBe(text);
  }, 60000);

  it('compares two implementations only against a reviewed baseline', () => {
    const draft = tmp('compare-draft.json');
    expect(fae('baseline', 'capture', 'examples/behavior/switch-user.actions.json', external, draft).code).toBe(0);
    expect(fae('baseline', 'compare', draft, external, 'examples/behavior/fae.mjs').code).toBe(2);
    const reviewed = tmp('reviewed.json');
    writeFileSync(reviewed, JSON.stringify({ ...json(readFileSync(draft, 'utf8')), status: 'reviewed' }));
    const { code, stdout } = fae('baseline', 'compare', reviewed, external, 'examples/behavior/fae.mjs');
    expect(code).toBe(0);
    expect(json(stdout)).toMatchObject({ status: 'passed', reference: { passed: true }, candidate: { passed: true } });
  }, 60000);

  it('exits 2 with usage for an unknown command', () => {
    const { code, stderr } = fae('publish');
    expect(code).toBe(2);
    expect(json(stderr)).toMatchObject({ status: 'review', diagnostics: [{ message: expect.stringMatching(/^Usage/) }] });
  });
});
