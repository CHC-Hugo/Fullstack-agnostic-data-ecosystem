import { writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { observePair, reviewedBaseline } from './baseline.js';
import { evidenceJSON } from './evidence.js';

// Count complete old/new comparisons. Keep both observations private.
export async function minimize(input: unknown, oldApp: string, newApp: string, out: string, budget: number) {
  if (!Number.isInteger(budget) || budget < 2 || budget > 1000) throw new Error('Use a replay budget of 2–1000');
  const record = reviewedBaseline(input);
  const { spec } = record;
  const subset = (ids: number[]) => ({
    ...record, spec: { ...spec, steps: ids.map(id => spec.steps[id]) },
  });
  let runs = 0;
  const review = (reason: string) => ({ status: 'review', reason, runs });
  async function trial(ids: number[]) {
    if (runs + 2 > budget) return 'budget';
    runs += 2;
    const sample = subset(ids);
    const first = await observePair(sample, oldApp, newApp);
    const second = await observePair(sample, oldApp, newApp);
    if (!isDeepStrictEqual(first, second)) return 'unstable';
    return first.report;
  }

  let kept = spec.steps.map((_, i) => i);
  const original = await trial(kept);
  if (typeof original === 'string') return review(original);
  if (!original.reference.passed) return review('invalid-reference');
  const failure = original.candidate.diagnostics[0];
  if (!failure?.step || !failure.path) return review('no-candidate-failure');
  const target = failure.step - 1;
  const field = failure.path.replace(/^\$\[\d+\]/, '');
  // Preserve original step identity even for repeated actions with identical names.
  // Restart the single-deletion pass after every successful reduction.
  let width = Math.ceil(kept.length / 2);
  while (width >= 1 && kept.length > 1) {
    let changed = false;
    for (let start = 0; start < kept.length; start += width) {
      const ids = kept.filter((id, i) => id === target || i < start || i >= start + width);
      if (ids.length === kept.length) continue;
      const result = await trial(ids);
      if (typeof result === 'string') return review(result);
      const path = '$[' + ids.indexOf(target) + ']' + field;
      if (result.reference.passed && result.candidate.diagnostics.some(d =>
        d.code === failure.code && d.path === path && d.action === failure.action && d.actual === failure.actual)) {
        kept = ids;
        changed = true;
        break;
      }
    }
    if (!changed) width = Math.floor(width / 2);
  }
  await writeFile(out, evidenceJSON(subset(kept)) + '\n', { flag: 'wx', mode: 0o600 });
  return { status: 'minimized', runs, failure, keptSteps: kept.map(i => i + 1),
    replay: ['fae', 'baseline', 'compare', out, oldApp, newApp] };
}
