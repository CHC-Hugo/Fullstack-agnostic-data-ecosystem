import { isDeepStrictEqual } from 'node:util';
import { verify } from './index.mjs';
import { parseSpec } from './spec.mjs';

const reserved = new Set(['__proto__', 'prototype', 'constructor']);

/** Project observations using approved field moves only. Never synthesize a value. */
export function mapTrace(spec, trace, rules) {
  const allowed = parseSpec(spec).aliases ?? [];
  if (!Array.isArray(rules) || rules.some(rule => !allowed.some(a => isDeepStrictEqual(a, rule)))) {
    throw new Error('Every mapping must match an alias declared by the specification');
  }
  const copy = structuredClone(trace);
  for (const { parent, from, to } of rules) {
    if ([...parent, from, to].some(k => reserved.has(k)) || from === to) {
      throw new Error('Invalid mapping path');
    }
    for (const row of copy) {
      let target = row.state;
      for (const key of parent) {
        target = target && Object.hasOwn(target, key) ? target[key] : null;
      }
      if (!target || typeof target !== 'object' || Array.isArray(target) || !Object.hasOwn(target, from)) continue;
      if (Object.hasOwn(target, to)) throw new Error('Ambiguous mapping, both fields exist: ' + to);
      target[to] = target[from];
      delete target[from];
    }
  }
  return copy;
}

export function proposeRepair(spec, trace) {
  const before = verify(spec, trace);
  if (before.passed) return { before, after: before, mapping: [] };
  const rules = [];
  let current = trace;
  let after = before;
  for (const alias of spec.aliases ?? []) {
    const projected = mapTrace(spec, current, [alias]);
    const candidate = verify(spec, projected);
    if (candidate.diagnostics.length < after.diagnostics.length) {
      rules.push(alias);
      current = projected;
      after = candidate;
      if (after.passed) break;
    }
  }
  return { before, after, mapping: after.passed ? rules : [] };
}
