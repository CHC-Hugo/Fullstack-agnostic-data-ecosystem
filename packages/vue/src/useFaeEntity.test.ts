import { effectScope, ref } from 'vue';
import { entityBridgeContract } from '../../core/src/testing/entity-bridge-contract.js';
import { useFaeEntity } from './useFaeEntity.js';

entityBridgeContract('Vue Entity Service', (service, observe) => {
  const scope = effectScope();
  const id = ref<string | null>(null);
  const state = scope.run(() => useFaeEntity(service, id))!;
  return {
    select(next) {
      id.value = next;
      observe(next, state.value);
    },
    read: () => state.value,
    async settle(update) { update(); await new Promise(resolve => setTimeout(resolve, 0)); },
    dispose: () => scope.stop(),
  };
});
