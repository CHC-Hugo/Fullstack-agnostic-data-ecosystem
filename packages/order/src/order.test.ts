import { it, expect } from 'vitest';
import { createOrderAdapter, createOrderEntityService } from './index.js';
import { createSqliteDocumentStore } from '@faehq/adapter-sqlite';

it('reads an order through the service after create, replacement and deletion', async () => {
  const adapter = createOrderAdapter(createSqliteDocumentStore());
  const { service, repository } = adapter;
  try {
    const order = { id: 'order-1', items: [{ sku: 'A', cents: 450 }] };
    await repository.create(order);
    expect(await service.fetch(order.id)).toMatchObject({ totalCents: 450, shipped: false });
    await repository.replace({ ...order, shipped: true });
    expect(await service.fetch(order.id)).toMatchObject({ shipped: true });
    await repository.delete(order.id);
    await expect(service.fetch(order.id)).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
  } finally {
    await adapter.disconnect();
  }
});

it.each([[12.5], [Number.MAX_SAFE_INTEGER, 1]])('rejects fractional or unsafe cents (%j)', async (...values) => {
  const service = createOrderEntityService({ fetchRaw: async id => ({
    id, items: values.map(cents => ({ sku: 'A', cents })),
  }) });
  await expect(service.fetch('1')).rejects.toMatchObject({
    code: 'INVALID_ORDER_AMOUNT', path: `$.items[${values.length - 1}].cents`,
    expected: 'safe integer cents and total',
    actual: values.length === 1 ? 'fractional cents' : 'unsafe total',
    help: expect.stringContaining('integer'),
  });
});

it('maps nested raw order items to a total in integer cents and defaults shipped', async () => {
  const service = createOrderEntityService({ fetchRaw: async id => ({
    id, items: [{ sku: 'A', cents: 1200 }, { sku: 'B', cents: 45 }],
  }) });
  expect(await service.fetch('1')).toEqual({
    id: '1', items: [{ sku: 'A', cents: 1200 }, { sku: 'B', cents: 45 }],
    shipped: false, totalCents: 1245,
  });
});
