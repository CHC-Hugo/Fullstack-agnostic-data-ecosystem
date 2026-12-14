import { z } from 'zod';

export const consumers = z.array(z.strictObject({
  name: z.string().min(1), paths: z.array(z.string().startsWith('$')).min(1),
  scenarios: z.array(z.string()).default([]),
})).max(500);

export type Manifest = z.input<typeof consumers>;
