import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createEntityService } from './entity-service.js';
import type { AsyncState, DataProvider } from './types.js';

interface Widget {
  id: string;
  label: string;
}

interface WidgetRaw {
  id: string;
  widget_label: string;
}

function toWidget(raw: WidgetRaw): Widget {
  return { id: raw.id, label: raw.widget_label };
}

describe('createEntityService (custom Entity)', () => {
  it('reports callback failures separately without sending a second terminal state', async () => {
    const failures: unknown[] = [];
    const service = createEntityService({
      provider: { fetchRaw: async (id: string) => id },
      toEntity: id => id,
      onSubscriberError: error => failures.push(error),
    });
    const events: string[] = [];
    const failure = new Error('view failed');
    service.subscribe('1', state => {
      events.push(state.status);
      if (state.status === 'success') throw failure;
    });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(events).toEqual(['loading', 'success']);
    expect(failures).toEqual([failure]);
  });

  it('rejects a cancelled fetch even if the provider ignores cancellation', async () => {
    const controller = new AbortController();
    const service = createEntityService({
      contract: z.string(),
      provider: { fetchRaw: async id => id },
      toEntity: id => id,
    });
    const pending = service.fetch('A', controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it('maps parsed data including a default for a missing field', async () => {
    const orders = createEntityService({
      contract: z.object({ id: z.string(), shipped: z.boolean().default(false) }),
      provider: { fetchRaw: async (id): Promise<unknown> => ({ id }) },
      toEntity: (raw) => ({ orderId: raw.id, shipped: raw.shipped }),
    });
    await expect(orders.fetch('a')).resolves.toEqual({ orderId: 'a', shipped: false });
  });

  it('rejects an invalid nested response before mapping it', async () => {
    const orders = createEntityService({
      contract: z.object({ items: z.array(z.object({ cents: z.number() })) }),
      provider: { fetchRaw: async (): Promise<unknown> => ({ items: [{ cents: '99' }] }) },
      toEntity: (raw) => raw.items[0].cents / 100,
    });
    await expect(orders.fetch('1')).rejects.toMatchObject({
      code: 'INVALID_RAW_ENTITY',
      message: expect.stringContaining('items.0.cents'),
      path: '$.items[0].cents',
      expected: 'number',
      actual: 'string',
      help: expect.stringContaining('number'),
    });
  });

  it('fetch maps Raw Entity to custom Entity via toEntity', async () => {
    const provider: DataProvider<WidgetRaw> = {
      async fetchRaw(id) {
        return { id, widget_label: 'Gauge' };
      },
    };
    const widgets = createEntityService({ provider, toEntity: toWidget });

    const widget = await widgets.fetch('w-1');

    expect(widget).toEqual({ id: 'w-1', label: 'Gauge' });
    expect(widget).not.toHaveProperty('widget_label');
  });

  it('subscribe emits loading then success for custom Entity', async () => {
    const provider: DataProvider<WidgetRaw> = {
      async fetchRaw(id) {
        return { id, widget_label: 'Dial' };
      },
    };
    const widgets = createEntityService({ provider, toEntity: toWidget });
    const states: AsyncState<Widget>[] = [];

    await new Promise<void>((resolve) => {
      widgets.subscribe('w-2', (state) => {
        states.push(state);
        if (state.status === 'success' || state.status === 'error') resolve();
      });
    });

    expect(states.map((s) => s.status)).toEqual(['loading', 'success']);
    expect(states[1]?.data).toEqual({ id: 'w-2', label: 'Dial' });
  });

  it('fetch surfaces provider failures as normalized Core Data errors', async () => {
    const provider: DataProvider<WidgetRaw> = {
      async fetchRaw() {
        throw new Error('upstream down');
      },
    };
    const widgets = createEntityService({ provider, toEntity: toWidget });

    await expect(widgets.fetch('w-3')).rejects.toMatchObject({
      code: 'UNKNOWN',
      message: 'upstream down',
    });
  });
});
