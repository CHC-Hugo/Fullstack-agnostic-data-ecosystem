import { performance } from 'node:perf_hooks';
import { createEntityService, createUserEntityService, toUserEntity, withSharedRequests } from '@faehq/core';
import { createSqliteAdapter } from '@faehq/adapter-sqlite';
import { z } from 'zod';

const raw = { id: '1', user_name: 'Ada', email_address: 'ada@example.com' };
const provider = { fetchRaw: async () => raw };
const generic = createEntityService({ provider, toEntity: toUserEntity });
const user = createUserEntityService({ provider: { fetchRawUser: provider.fetchRaw } });
const validated = createEntityService({
  provider, toEntity: toUserEntity,
  contract: z.object({ id: z.string(), user_name: z.string(), email_address: z.string() }),
});
const db = createSqliteAdapter();
const cases = [
  ['direct', 50000, async () => toUserEntity(await provider.fetchRaw())],
  ['generic', 50000, () => generic.fetch('1')],
  ['user', 50000, () => user.fetch('1')],
  ['zod', 25000, () => validated.fetch('1')],
  ['subscribe', 15000, () => new Promise((resolve, reject) => user.subscribe('1', s => {
    if (s.status === 'success') resolve(s.data);
    if (s.status === 'error') reject(s.error);
  }))],
  ['sqliteById', 10000, i => db.repository.findById(String(i % 1000))],
  ['sqliteAll1000', 30, () => db.repository.findAll()],
].map(([name, iterations, run]) => ({ name, iterations, run, samples: [] }));

try {
  for (let i = 0; i < 1000; i++) {
    await db.repository.create({ ...raw, id: String(i), email_address: i + '@example.com' });
  }
  for (let round = 0; round < 10; round++) {
    for (const { iterations, run, samples } of cases.reverse()) {
      const start = performance.now();
      for (let i = 0; i < iterations; i++) {
        if (!(await run(i))) throw new Error('Missing result');
      }
      if (round) samples.push((performance.now() - start) * 1000 / iterations);
    }
  }
  let requests = 0;
  const count = createEntityService({
    provider: { async fetchRaw() { requests++; return raw; } }, toEntity: toUserEntity,
  });
  const burst = async service => {
    requests = 0;
    await Promise.all(Array.from({ length: 20 }, () => service.fetch('1')));
    return requests;
  };
  const report = {
    node: process.version, platform: process.platform, unit: 'us/op', rounds: 9,
    requestsFor20Readers: { default: await burst(count), shared: await burst(withSharedRequests(count)) },
    results: cases.map(({ name, iterations, samples }) => {
      samples.sort((a, b) => a - b);
      return { name, iterations, median: samples[4], min: samples[0], max: samples[8] };
    }),
  };
  if (process.argv.includes('--json')) console.log(JSON.stringify(report));
  else {
    console.log(report.node, report.platform, report.unit, '20 readers:', report.requestsFor20Readers);
    console.table(report.results.map(({ name, iterations, median, min, max }) =>
      ({ name, iterations, median: median.toFixed(3), min: min.toFixed(3), max: max.toFixed(3) })));
  }
} finally {
  await db.disconnect();
}
