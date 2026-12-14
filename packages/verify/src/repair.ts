import { isDeepStrictEqual } from 'node:util';
import { verify, type Observation } from './index.js';
import { parseSpec, type Spec } from './spec.js';

const reserved = new Set(['__proto__', 'prototype', 'constructor']);

/** Project observations using approved field moves only. Never synthesize a value. */
export function mapTrace(spec: unknown, trace: Observation[], rules: NonNullable<Spec['aliases']>) {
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
      let target: unknown = row.state;
      for (const key of parent) {
        target = target && typeof target === 'object' && Object.hasOwn(target, key) ? Reflect.get(target, key) : null;
      }
      if (!target || typeof target !== 'object' || Array.isArray(target) || !Object.hasOwn(target, from)) continue;
      if (Object.hasOwn(target, to)) throw new Error('Ambiguous mapping, both fields exist: ' + to);
      const fields = target as Record<string, unknown>;
      fields[to] = fields[from];
      delete fields[from];
    }
  }
  return copy;
}

export function proposeRepair(spec: Spec, trace: Observation[]) {
  const before = verify(spec, trace);
  if (before.passed) return { before, after: before, mapping: [] };
  const rules: NonNullable<Spec['aliases']> = [];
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
