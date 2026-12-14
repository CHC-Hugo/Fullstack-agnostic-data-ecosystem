import { isDeepStrictEqual } from 'node:util';
import { jsonPath } from './diagnostics.mjs';
import { parseSpec } from './spec.mjs';

const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
function show(value, keys) {
  if (value === undefined) return 'missing';
  if (value === null) return 'null';
  if (Array.isArray(value)) return `array (length ${value.length})`;
  if (object(value)) return 'object';
  if (keys.some(key => /password|token|secret|authorization|cookie|email|api[_-]?key/i.test(key))) {
    return typeof value + ' (redacted)';
  }
  return JSON.stringify(value)?.slice(0, 120);
}

function compare(expected, actual, keys, emit, exact) {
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

function advice(key, expected, actual) {
  if (key === 'data' && expected === null) return 'Clear the previous result before exposing a new selection.';
  if (key === 'action') return 'Record exactly one observation per action, in specification order.';
  if (actual === undefined) return `Expose ${key} in the response mapper or restore the missing producer field.`;
  if (key === 'status') return 'Check subscription order and state transitions for the selected id.';
  return 'Check the producer and mapper for this step. Verify units and stale request handling.';
}

/** Trace entries are { action, state }. Expected object fields are a subset, arrays are ordered. */
export function verify(spec, trace, { source, exact = false } = {}) {
  const { scenario, steps } = parseSpec(spec);
  if (!Array.isArray(trace)) throw new Error('Expected a JSON array of {action, state} observations');
  const diagnostics = [];
  for (let index = 0; index < Math.max(steps.length, trace.length); index++) {
    const step = steps[index], row = trace[index];
    const emit = (keys, wanted, got) => {
      diagnostics.push({
        code: keys[0] === 'action' ? 'FAE201' : 'FAE202',
        message: 'Behavior differs from ' + scenario,
        step: index + 1, action: step?.action ?? 'end',
        path: jsonPath([index, ...keys]), ...source?.location([index, ...keys]),
        expected: show(wanted, keys), actual: show(got, keys), help: advice(keys.at(-1), wanted, got),
      });
    };
    if (!step || !object(row) || step.action !== row.action) {
      emit(['action'], step?.action, row?.action);
      continue;
    }
    compare(step.expect, row.state, ['state'], emit, exact);
  }
  return { scenario, passed: !diagnostics.length, steps: steps.length, diagnostics };
}

/** Require a passing reference before treating its entire state as a golden trace. */
export function diff(spec, baseline, candidate, source) {
  if (!verify(spec, baseline).passed) throw new Error('Baseline fails its own specification');
  return verify({ ...spec, steps: spec.steps.map((step, i) => ({
    ...step, expect: baseline[i].state,
  })) }, candidate, { source, exact: true });
}

export async function capture(spec, adapter) {
  const { steps } = parseSpec(spec);
  const trace = [];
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
