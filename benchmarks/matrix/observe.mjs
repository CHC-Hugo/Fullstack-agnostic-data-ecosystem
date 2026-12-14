import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { createEntityController, createUserEntityService } from '@faehq/core';
import { createHttpUserProvider } from '@faehq/http';
import { capture, verify } from '@faehq/verify';
import { providerAdapter } from '../../scripts/check-http-provider.mjs';

const [stack, port, mode] = process.argv.slice(2);
const base = 'http://127.0.0.1:' + Number(port) + '/' + stack;
const parity = JSON.parse(await readFile('contracts/behavior/provider-parity.json', 'utf8'));
function step(action, id) {
  const item = parity.steps.find(s => s.action === action && s.input === id);
  if (!item) throw new Error('Fixture not found: ' + action + '/' + id);
  return item;
}
const user = id => step('user', id);
const order = id => step('order', id);
const cases = {
  'user-switch': [{ action: 'switch', input: ['1', 'extra'], expect: { events: [
    { status: 'loading', data: null, error: null },
    { status: 'success', data: user('1').expect.data, error: null },
    { status: 'loading', data: null, error: null },
    { status: 'success', data: user('extra').expect.data, error: null },
    { status: 'idle', data: null, error: null },
  ] } }],
  'user-missing': [user('missing')],
  'order-total': [order('1')],
  'user-extra-fields': [user('1'), user('extra')],
  'subscription-order': [step('subscribe', '1')],
  'user-renamed': [user('renamed')],
  'user-id-type': [user('wrong')],
  'order-missing': [order('missing')],
  'order-amount-type': [order('wrong')],
};

async function switchUsers(_, ids) {
  const controller = createEntityController(createUserEntityService({
    provider: createHttpUserProvider({ collection: base + '/users', timeoutMs: 5000 }),
  }));
  const events = [];
  let done;
  const stop = controller.subscribe(state => {
    if (events.length || state.status !== 'idle') events.push(state);
    if (state.status === 'success' || state.status === 'error') done();
  });
  try {
    for (const id of ids) {
      await new Promise(resolve => { done = resolve; controller.select(id); });
    }
    controller.select(null);
    return { events };
  } finally {
    stop();
    controller.dispose();
  }
}

const results = [];
for (const [scenario, steps] of Object.entries(cases)) {
  if (mode === 'smoke' && results.length === 3) break;
  const spec = { version: parity.version, scenario, steps };
  const samples = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const start = performance.now();
    const adapter = scenario === 'user-switch' ? { perform: switchUsers } : providerAdapter(base);
    const trace = await capture(spec, adapter);
    const result = verify(spec, trace);
    samples.push({ trace, verdict: result.passed ? 'pass' : 'drift', ms: performance.now() - start });
  }
  results.push({ spec, samples });
}
console.log(JSON.stringify(results));
