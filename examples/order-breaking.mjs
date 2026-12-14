import { z } from 'zod';
import order from './order.mjs';

export default order.extend({
  items: z.array(z.object({ sku: z.string(), cents: z.string() })),
});
