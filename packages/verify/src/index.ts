import { parseSpec } from './spec.js';
import type { Observation } from './engine.js';
export { verify, diff, type Observation } from './engine.js';

export interface Adapter {
  perform(action: string, input: unknown): unknown;
  dispose?(): unknown;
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
