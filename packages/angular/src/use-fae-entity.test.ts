// @vitest-environment jsdom
import 'zone.js';
import '@angular/compiler';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { entityBridgeContract } from '../../core/src/testing/entity-bridge-contract.js';
import { useFaeEntity } from './use-fae-entity.js';

TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());
entityBridgeContract('Angular Entity Service', (service, observe) => {
  const id = signal<string | null>(null);
  const state = TestBed.runInInjectionContext(() => useFaeEntity(service, id));
  return {
    select(next) {
      id.set(next);
      observe(next, state());
      TestBed.flushEffects();
    },
    read: state,
    async settle(update) { update(); await new Promise(resolve => setTimeout(resolve, 0)); },
    dispose: () => TestBed.resetTestingModule(),
  };
});
