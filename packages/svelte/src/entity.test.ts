import { writable } from 'svelte/store';
import type { AsyncState } from '@faehq/core';
import { entityBridgeContract } from '../../core/src/testing/entity-bridge-contract.js';
import { entityStore } from './index.js';

entityBridgeContract('Svelte Entity Service', (service, observe) => {
  const id = writable<string | null>(null);
  let current: AsyncState<string>;
  const dispose = entityStore(service, id).subscribe(state => { current = state; });
  return {
    select(next) { id.set(next); observe(next, current); },
    read: () => current,
    async settle(update) { update(); await new Promise(resolve => setTimeout(resolve, 0)); },
    dispose,
  };
});
