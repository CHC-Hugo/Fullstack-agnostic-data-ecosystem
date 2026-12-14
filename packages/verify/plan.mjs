import { z } from 'zod';
import { compareParsed, parseSchema } from './schema.mjs';
import { jsonPath } from './diagnostics.mjs';
import { verify } from './index.mjs';

const consumers = z.array(z.strictObject({
  name: z.string().min(1), paths: z.array(z.string().startsWith('$')).min(1),
  scenarios: z.array(z.string()).default([]),
})).max(500);

function covers(parent, child) {
  return child === parent || child.startsWith(parent + '.') || child.startsWith(parent + '[');
}

export function verifyChange({ baseline, candidate, consumers, observations = [] }) {
  const report = plan(baseline, candidate, consumers);
  const checks = observations.map(({ spec, trace }) => verify(spec, trace));
  const seen = new Set(checks.map(c => c.scenario));
  const missing = report.replay.filter(name => !seen.has(name));
  const uncovered = report.changes.filter(change => !report.impact.some(
    consumer => consumer.scenarios.length && consumer.paths.includes(change.path)
  )).map(c => c.path);
  const status = report.status === 'breaking' ? 'breaking' : checks.some(c => !c.passed) ? 'failed'
    : missing.length || uncovered.length || !checks.length ? 'review' : 'passed';
  return { ...report, status, checks, missing, uncovered };
}

/** Compare wire contracts. No database connection or inferred rename is involved. */
export function plan(before, after, manifest = []) {
  const previous = parseSchema(before), next = parseSchema(after);
  const report = compareParsed(previous, next);
  const changes = report.diagnostics.map(d => ({
    path: d.path, operation: d.code === 'FAE103' ? 'retire' : d.code === 'FAE105' ? 'add' : 'alter',
    risk: 'breaking', instruction: d.help,
  }));
  function visit(a, b, path) {
    if (a.type !== b.type) return;
    if (b.type === 'array') return visit(a.items, b.items, path + '[]');
    if (b.type !== 'object') return;
    for (const [key, field] of Object.entries(b.properties)) {
      const target = path + jsonPath([key]).slice(1);
      if (Object.hasOwn(a.properties, key)) {
        visit(a.properties[key], field, target);
        continue;
      }
      const relation = field['x-fae-relation'];
      let change = changes.find(row => row.path === target);
      if (!change) {
        change = { path: target, operation: 'add', risk: 'additive',
          instruction: 'Deploy readers that tolerate absence before enabling writes.' };
        changes.push(change);
      }
      change.type = field.type;
      change.required = b.required.includes(key);
      change.storage = relation === 'many' ? 'ID list or indexed join table'
        : relation === 'one' ? 'reference ID' : 'document property';
      if (change.required) change.instruction = 'Introduce as optional, backfill and verify all rows, then enforce presence.';
      if (relation) change.instruction += ' Check referenced IDs and access rules before enabling expansion.';
    }
  }
  visit(previous, next, '$');
  const impact = consumers.parse(manifest).flatMap(({ name, paths, scenarios }) => {
    const affected = changes.filter(c => paths.some(p => covers(p, c.path) || covers(c.path, p)));
    return affected.length ? [{ name, paths: affected.map(c => c.path), scenarios }] : [];
  });
  return {
    ...report, changes, impact, coverage: manifest.length ? 'declared consumers only' : 'unknown',
    replay: [...new Set(impact.flatMap(row => row.scenarios))],
    rollback: changes.length ? 'Keep the old reader and original data until both versions pass replay.' : null,
  };
}
