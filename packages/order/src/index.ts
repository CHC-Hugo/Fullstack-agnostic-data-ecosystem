import { z } from 'zod';
import { createEntityService, type DataProvider } from '@faehq/core';
import { documentRepository, repositoryProvider, type DocumentStore } from '@faehq/core/repository';

export const orderSchema = z.object({
  id: z.string(),
  items: z.array(z.object({ sku: z.string(), cents: z.number() })),
  shipped: z.boolean().optional(),
}).meta({ title: 'OrderRaw' });

export type OrderRaw = z.infer<typeof orderSchema>;
export type Order = OrderRaw & { shipped: boolean; totalCents: number };

function toOrder(raw: OrderRaw): Order {
  const totalCents = raw.items.reduce((sum, item, index) => {
    if (!Number.isSafeInteger(item.cents) || !Number.isSafeInteger(sum + item.cents)) {
      throw {
        code: 'INVALID_ORDER_AMOUNT',
        message: 'Order amounts and totals must be safe integers in cents',
        path: `$.items[${index}].cents`,
        expected: 'safe integer cents and total',
        actual: !Number.isInteger(item.cents) ? 'fractional cents'
          : !Number.isSafeInteger(item.cents) ? 'unsafe cents' : 'unsafe total',
        help: 'Send integer minor units and keep the running total within the safe integer range.',
      };
    }
    return sum + item.cents;
  }, 0);
  return { ...raw, shipped: raw.shipped ?? false, totalCents };
}

export function createOrderEntityService(provider: DataProvider<unknown>) {
  return createEntityService({ contract: orderSchema, provider, toEntity: toOrder });
}

export function createOrderAdapter(store: DocumentStore) {
  const repository = documentRepository(store, value => {
    const raw = orderSchema.parse(value);
    toOrder(raw);
    return raw;
  });
  const provider = repositoryProvider('Order', repository);
  const service = createEntityService({ provider, toEntity: toOrder });
  return { service, provider, repository, disconnect: repository.disconnect };
}
