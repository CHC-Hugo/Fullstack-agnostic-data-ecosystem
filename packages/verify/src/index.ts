import { isDeepStrictEqual } from 'node:util';
import { jsonPath, type Keys, type Source, type Diagnostic } from './diagnostics.js';
import { parseSpec } from './spec.js';

export interface Adapter {
  perform(action: string, input: unknown): unknown;
  dispose?(): unknown;
}
export interface Observation { action: string; state: unknown }
type Emit = (keys: Keys, expected: unknown, actual: unknown) => void;

const object = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const sensitive = (keys: Keys) => keys.some(key => /password|token|secret|authorization|cookie|email|api[_-]?key/i.test(String(key)));
function show(value: unknown, keys: Keys) {
  if (value === undefined) return 'missing';
  if (value === null) return 'null';
  if (Array.isArray(value)) return `array (length ${value.length})`;
  if (object(value)) return 'object';
  if (sensitive(keys)) {
    return typeof value + ' (redacted)';
  }
  return Object.is(value, -0) ? '-0' : JSON.stringify(value)?.slice(0, 120);
}

function compare(expected: unknown, actual: unknown, keys: Keys, emit: Emit, exact: boolean) {
  if (isDeepStrictEqual(expected, actual)) return;
  if (object(expected) && object(actual)) {
    for (const [key, value] of Object.entries(expected)) {
      compare(value, Object.hasOwn(actual, key) ? actual[key] : undefined, [...keys, key], emit, exact);
    }
    if (exact) {
      for (const key of Object.keys(actual)) {
        if (!Object.hasOwn(expected, key)) emit([...keys, key], undefined, actual[key]);
      }
    }
  } else if (Array.isArray(expected) && Array.isArray(actual) && expected.length === actual.length) {
    expected.forEach((value, i) => compare(value, actual[i], [...keys, i], emit, exact));
  } else {
    emit(keys, expected, actual);
  }
}

function advice(key: string | number | undefined, expected: unknown, actual: unknown) {
  if (actual === undefined) return `Expose ${key} in the response mapper or restore the missing producer field.`;
  if (key === 'data' && expected === null) return 'Clear the previous result before exposing a new selection.';
  if (key === 'status') return 'Check subscription order and state transitions for the selected id.';
  return 'Check the producer and mapper for this step. Verify units and stale request handling.';
}

// Adapters and SDK calls can bypass the file reader. Check unselected fields too.
function checkObservation(value: unknown, path: (string | number)[], parents: Set<object>) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) return;
  if (typeof value !== 'object' || parents.has(value) ||
      (!Array.isArray(value) && ![Object.prototype, null].includes(Object.getPrototypeOf(value))) ||
      Object.hasOwn(value, '__proto__')) {
    throw Object.assign(new Error('Invalid JSON observation'), {
      code: 'FAE001', path: jsonPath(path),
      help: 'Record finite JSON values without cycles or reserved keys.',
    });
  }
  parents.add(value);
  const keys = Array.isArray(value) ? value.keys() : Object.keys(value);
  for (const key of keys) {
    path.push(key);
    if (!Object.hasOwn(value, key)) throw Object.assign(new Error('Sparse observation array'), {
      code: 'FAE001', path: jsonPath(path), help: 'Supply an explicit JSON value at the missing index.',
    });
    checkObservation(Reflect.get(value, key), path, parents);
    path.pop();
  }
  parents.delete(value);
}

/** Trace entries are { action, state }. Expected object fields are a subset, arrays are ordered. */
export function verify(spec: unknown, trace: unknown, { source, exact = false }: { source?: Source; exact?: boolean } = {}) {
  return evaluate(parseSpec(spec), trace, source, exact);
}

function evaluate({ scenario, steps }: ReturnType<typeof parseSpec>, trace: unknown,
  source: Source | undefined, exact: boolean, baseline?: Observation[]) {
  if (!Array.isArray(trace)) throw Object.assign(new Error('Expected a JSON array of {action, state} observations'), { code: 'FAE001' });
  checkObservation(trace, [], new Set());
  if (trace.length < steps.length) throw Object.assign(new Error('Incomplete trace'), {
    code: 'FAE001', path: jsonPath([trace.length]),
    help: 'Record one observation for each action before comparing behavior.',
  });
  for (const [i, row] of trace.entries()) {
    if (!object(row) || !Object.hasOwn(row, 'action') || typeof row.action !== 'string' ||
        !row.action || !Object.hasOwn(row, 'state') || row.state === undefined) {
      throw Object.assign(new Error('Malformed observation'), {
        code: 'FAE001', path: jsonPath([i]), ...source?.location([i]),
        help: 'Supply a nonempty action name and a state for every observation.',
      });
    }
  }
  const diagnostics: Diagnostic[] = [];
  for (let index = 0; index < Math.max(steps.length, trace.length); index++) {
    const step = steps[index], row = trace[index];
    const emit: Emit = (keys, wanted, got) => {
      const action = keys[0] === 'action';
      const signed = wanted === 0 && got === 0 && !sensitive(keys);
      const [reason, kind] = action ? ['action-order', 'check-action-order']
        : signed ? ['signed-zero', 'check-number-normalization']
        : got === undefined ? ['missing-field', 'restore-field']
        : wanted === undefined ? ['extra-field', 'check-projection']
        : keys.at(-1) === 'data' && wanted === null ? ['unexpected-data', 'clear-previous-result']
        : ['value-mismatch', 'check-mapper'];
      diagnostics.push({
        code: action ? 'FAE201' : 'FAE202', reason, suggestion: { kind },
        message: signed ? 'Signed zero mismatch' : 'Behavior differs from ' + scenario,
        step: index + 1, action: step?.action ?? 'end',
        path: jsonPath([index, ...keys]), ...source?.location([index, ...keys]),
        expected: show(wanted, keys), actual: show(got, keys),
        help: signed ? 'Check whether rounding or serialization changed negative zero.'
          : reason === 'extra-field' ? 'Review the new field against the approved projection.'
          : action ? 'Record exactly one observation per action, in specification order.'
          : advice(keys.at(-1), wanted, got),
      });
    };
    if (!step || step.action !== row.action) {
      emit(['action'], step?.action, row?.action);
      continue;
    }
    compare(baseline ? baseline[index].state : step.expect, row.state, ['state'], emit, exact);
  }
  return { scenario, passed: !diagnostics.length, steps: steps.length, diagnostics };
}

/** Require a passing reference before treating its entire state as a golden trace. */
export function diff(input: unknown, baseline: Observation[], candidate: unknown, source?: Source) {
  const spec = parseSpec(input);
  if (!evaluate(spec, baseline, undefined, false).passed) throw new Error('Baseline fails its own specification');
  return evaluate(spec, candidate, source, true, baseline);
}

export async function capture(spec: unknown, adapter: Adapter) {
  const { steps } = parseSpec(spec);
  const trace: Observation[] = [];
  try {
    for (const { action, input } of steps) {
      const state = await adapter.perform(action, structuredClone(input));
      trace.push({ action, state: structuredClone(state) });
    }
    return trace;
  } finally {
    await adapter.dispose?.();
  }
}
