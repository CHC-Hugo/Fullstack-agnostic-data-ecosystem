import { pathToFileURL } from 'node:url';
import type { Adapter, Observation } from './index.js';
import type { Actions } from './baseline.js';

// Copy only explicitly selected leaves. Never transfer the adapter's raw response.
function project(state: unknown, paths: string[]) {
  const result: Record<string, unknown> = {};
  for (const path of paths) {
    let value = state;
    let target = result;
    const keys = path.split('.');
    for (const [index, key] of keys.entries()) {
      if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) {
        throw new Error('Missing observation');
      }
      value = Reflect.get(value, key);
      if (index === keys.length - 1) {
        if (value !== null && typeof value !== 'boolean' && typeof value !== 'string' &&
            !(typeof value === 'number' && Number.isFinite(value))) throw new Error('Expected scalar');
        target[key] = value;
      } else {
        target[key] ??= {};
        target = target[key] as Record<string, unknown>;
      }
    }
  }
  return result;
}

process.once('message', async ({ adapter, steps }: { adapter: string; steps: Actions['steps'] }) => {
  try {
    const app: Adapter = await import(pathToFileURL(adapter).href);
    const trace: Observation[] = [];
    try {
      for (const { action, input, observe } of steps) {
        trace.push({ action, state: project(await app.perform(action, input), observe) });
      }
    } finally {
      await app.dispose?.();
    }
    process.send!(trace);
  } catch {
    process.exitCode = 1;
  } finally {
    process.disconnect();
  }
});
