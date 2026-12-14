import { getContext, setContext } from 'svelte';
import { derived, readable, type Readable } from 'svelte/store';
import { defaultUserEntityService, type AsyncState, type EntityService, type UserEntity } from '@faehq/core';

type Id = string | null | undefined;
type Selection = Id | Readable<Id>;
const userKey = Symbol('fae.user');

export function provideUserService(service: EntityService<UserEntity>) {
  return setContext(userKey, service);
}

/** Svelte tears down the previous subscription on id change or last unsubscribe. */
export function entityStore<T>(service: EntityService<T>, id: Selection): Readable<AsyncState<T>> {
  const source = id && typeof id === 'object' ? id : readable<Id>(id);
  return derived<Readable<Id>, AsyncState<T>>(source, (key, set) => {
    if (!key) {
      set({ status: 'idle', data: null, error: null });
      return;
    }
    return service.subscribe(key, set);
  }, { status: 'idle', data: null, error: null });
}

/** Call during component initialization to resolve an optional parent service. */
export function userStore(id: Selection, service?: EntityService<UserEntity>) {
  return entityStore(service ?? getContext<EntityService<UserEntity>>(userKey) ?? defaultUserEntityService, id);
}
