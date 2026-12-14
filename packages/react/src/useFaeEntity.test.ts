// @vitest-environment jsdom
import { act, createElement, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import type { AsyncState } from '@faehq/core';
import { entityBridgeContract } from '../../core/src/testing/entity-bridge-contract.js';
import { useFaeEntity } from './useFaeEntity.js';

entityBridgeContract('React Entity Service', (service, observe) => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(document.createElement('div'));
  let current: AsyncState<string>;
  function View({ id }: { id: string | null }) {
    const state = useFaeEntity(service, id);
    useLayoutEffect(() => {
      current = state;
      observe(id, state);
    });
    return null;
  }
  return {
    async select(id) { await act(async () => root.render(createElement(View, { id }))); },
    read: () => current,
    async settle(update) { await act(async () => update()); },
    dispose() { act(() => root.unmount()); },
  };
});
