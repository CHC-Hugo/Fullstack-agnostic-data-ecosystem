import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { capture, diff, verify, type Observation } from './index.js';
import { render, sourceDocument } from './diagnostics.js';
import { parseSpec } from './spec.js';
import { mapTrace, proposeRepair } from './repair.js';

const root = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const spec = JSON.parse(read('contracts/behavior/switch-user.json'));
const reference: Observation[] = JSON.parse(read('examples/behavior/reference.json'));

/** Return a copy of the reference trace changed by `edit`. */
function traced(edit: (trace: any[]) => void) {
  const copy = structuredClone(reference);
  edit(copy);
  return copy;
}

describe('trace verification', () => {
  it('locates multiple differences across CRLF, CR and LF with UTF-16 columns', () => {
    const file = sourceDocument('[\r\n{"action":"get",\r"state":{"😀":1,"x":1,\n"y":2}}]', 'mixed.json');
    const result = verify({ version: 1, scenario: 'mixed',
      steps: [{ action: 'get', expect: { y: 0, x: 0, '😀': 0 } }] }, file.data, { source: file });
    expect(result.diagnostics.map(d => [d.line, d.column])).toEqual([[4, 1], [3, 17], [3, 10]]);
  });

  it('passes a trace that matches every step', () => {
    expect(verify(spec, reference)).toEqual({ scenario: 'switch-user', passed: true, steps: 5, diagnostics: [] });
  });

  it('locates stale data in the source file with a fix hint', () => {
    const file = sourceDocument(read('examples/behavior/stale.json'), 'stale.json');
    const result = verify(spec, file.data, { source: file });
    expect(result.passed).toBe(false);
    expect(result.diagnostics).toEqual([{
      code: 'FAE202', message: 'Behavior differs from switch-user', step: 3, action: 'select',
      reason: 'unexpected-data', suggestion: { kind: 'clear-previous-result' },
      path: '$[2].state.data', file: 'stale.json', line: 4, column: 50, anchor: '$[2].state.data',
      expected: 'null', actual: 'object', help: 'Clear the previous result before exposing a new selection.',
    }]);
  });

  it('treats expected objects as subsets and ignores extra observed fields', () => {
    const extra = traced(t => { t[1].state.data.name = 'Ada'; t[1].state.requestId = 7; });
    expect(verify(spec, extra).passed).toBe(true);
  });

  it('reports actions out of order and extra observations as drift', () => {
    const swapped = traced(t => { t[0].action = 'settle'; });
    expect(verify(spec, swapped).diagnostics).toEqual([expect.objectContaining({
      code: 'FAE201', step: 1, path: '$[0].action', expected: '"select"', actual: '"settle"',
    })]);
    expect(verify(spec, [...reference, reference[4]]).diagnostics).toEqual([expect.objectContaining({
      code: 'FAE201', step: 6, action: 'end', expected: 'missing',
    })]);
  });

  it('requires review instead of a verdict for incomplete or malformed traces', () => {
    expect(() => verify(spec, reference.slice(0, 4))).toThrow(expect.objectContaining({
      code: 'FAE001', path: '$[4]', message: 'Incomplete trace',
    }));
    const malformed = traced(t => { delete t[2].state; });
    expect(() => verify(spec, malformed)).toThrow(expect.objectContaining({
      code: 'FAE001', path: '$[2]', message: 'Malformed observation',
    }));
  });

  it('never prints sensitive observed values', () => {
    const leaked = traced(t => { t[1].state.data.email = 'someone-else@example.com'; });
    const [diagnostic] = verify(spec, leaked).diagnostics;
    expect(diagnostic).toMatchObject({ path: '$[1].state.data.email', actual: 'string (redacted)' });
    expect(JSON.stringify(diagnostic)).not.toContain('someone-else');
  });

  it('rejects a trace that is not an array', () => {
    expect(() => verify(spec, { action: 'select' })).toThrow(/JSON array/);
  });
});

describe('baseline comparison', () => {
  it('compares every recorded field, including fields the scenario does not name', () => {
    const extra = traced(t => { t[1].state.requestId = 7; });
    expect(diff(spec, reference, reference).passed).toBe(true);
    expect(diff(spec, reference, extra).diagnostics).toEqual([expect.objectContaining({
      code: 'FAE202', path: '$[1].state.requestId', expected: 'missing', actual: '7',
    })]);
  });

  it('refuses a baseline that fails its own scenario', () => {
    const stale = JSON.parse(read('examples/behavior/stale.json'));
    expect(() => diff(spec, stale, reference)).toThrow('Baseline fails its own specification');
  });
});

describe('live capture', () => {
  it('records one observation per step and disposes the adapter', async () => {
    const dispose = vi.fn();
    const inputs: unknown[] = [];
    const trace = await capture(spec, {
      perform(action, input) {
        inputs.push(input);
        return { status: action === 'clear' ? 'idle' : 'loading', data: null };
      },
      dispose,
    });
    expect(trace.map(row => row.action)).toEqual(['select', 'settle', 'select', 'settle', 'clear']);
    expect(inputs).toEqual(['A', undefined, 'B', undefined, undefined]);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('disposes the adapter when an action throws', async () => {
    const dispose = vi.fn();
    const failing = { perform() { throw new Error('boom'); }, dispose };
    await expect(capture(spec, failing)).rejects.toThrow('boom');
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('isolates recorded states from later mutation by the adapter', async () => {
    const state = { status: 'loading', data: null as unknown };
    const trace = await capture(spec, { perform() { return state; } });
    state.status = 'changed';
    expect(trace[0].state).toEqual({ status: 'loading', data: null });
  });
});

describe('input diagnostics', () => {
  it('rejects an invalid scenario with a located FAE002', () => {
    const text = '{\n  "version": 2,\n  "scenario": "x",\n  "steps": []\n}';
    const file = sourceDocument(text, 'bad.json');
    expect(() => parseSpec(file.data, file)).toThrow(expect.objectContaining({
      code: 'FAE002', path: '$.version', file: 'bad.json', line: 2, column: 3,
    }));
  });

  it('rejects a step with an empty expectation', () => {
    const empty = { version: 1, scenario: 'x', steps: [{ action: 'a', expect: {} }] };
    expect(() => parseSpec(empty)).toThrow(expect.objectContaining({ code: 'FAE002', path: '$.steps[0].expect' }));
  });

  it('reports malformed JSON with its line and column', () => {
    expect(() => sourceDocument('[\n  {"action": }\n]', 'broken.json')).toThrow(expect.objectContaining({
      code: 'FAE001', file: 'broken.json', line: 2, column: 14,
    }));
  });

  it('refuses the __proto__ key', () => {
    expect(() => sourceDocument('{"__proto__": {"polluted": true}}', 'proto.json')).toThrow(/__proto__/);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('renders a diagnostic like a compiler error', () => {
    const file = sourceDocument(read('examples/behavior/stale.json'), 'examples/behavior/stale.json');
    const [diagnostic] = verify(spec, file.data, { source: file }).diagnostics;
    expect(render(diagnostic)).toBe([
      'error[FAE202]: Behavior differs from switch-user',
      '  --> examples/behavior/stale.json:4:50',
      '   = step 3: select',
      '   |',
      '   | $[2].state.data',
      '   |            ^^^^',
      '   = expected: null',
      '   = actual: object',
      '   = help: Clear the previous result before exposing a new selection.',
    ].join('\n'));
  });
});

describe('repair mapping', () => {
  const alias = { parent: ['data'], from: 'email_address', to: 'email' };
  const renamed = traced(t => {
    for (const row of t) {
      if (row.state.data) {
        row.state.data.email_address = row.state.data.email;
        delete row.state.data.email;
      }
    }
  });

  it('proposes a declared alias only when the projected trace passes', () => {
    const { before, after, mapping } = proposeRepair(parseSpec(spec), renamed);
    expect(before.passed).toBe(false);
    expect(after.passed).toBe(true);
    expect(mapping).toEqual([alias]);
  });

  it('proposes nothing when declared aliases cannot fix the trace', () => {
    const stale = JSON.parse(read('examples/behavior/stale.json'));
    expect(proposeRepair(parseSpec(spec), stale).mapping).toEqual([]);
  });

  it('moves fields without changing the original trace', () => {
    const snapshot = structuredClone(renamed);
    const mapped = mapTrace(spec, renamed, [alias]);
    expect(verify(spec, mapped).passed).toBe(true);
    expect(renamed).toEqual(snapshot);
  });

  it('refuses mappings the scenario does not declare', () => {
    expect(() => mapTrace(spec, renamed, [{ parent: ['data'], from: 'id', to: 'email' }]))
      .toThrow(/declared by the specification/);
  });

  it('refuses to overwrite a field that already exists', () => {
    const both = traced(t => { t[1].state.data.email_address = 'x@example.com'; });
    expect(() => mapTrace(spec, both, [alias])).toThrow(/both fields exist/);
  });
});
