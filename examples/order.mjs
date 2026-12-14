import { z } from 'zod';

export default z.object({
  id: z.string(),
  items: z.array(z.object({ sku: z.string(), cents: z.number() })),
  shipped: z.boolean().optional(),
}).meta({ title: 'OrderRaw' });
