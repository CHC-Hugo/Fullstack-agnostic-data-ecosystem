import type { DocumentStore } from '@faehq/core/repository';
import { createPlanner } from './batch.js';
import { Relation, type Fields } from './fields.js';
import type { Loaders } from './selection.js';

type Key<F extends Fields> = keyof Loaders<F> & string;
export type LinkCommands<F extends Fields> = {
  link(owner: string, relation: Key<F>, target: string): Promise<boolean>;
  unlink(owner: string, relation: Key<F>, target: string): Promise<boolean>;
};

// Queue changes per store and owner, including those from another view of the same store.
const writers = new WeakMap<DocumentStore, Map<string, Promise<void>>>();
function serialize(store: DocumentStore, id: string, write: () => Promise<boolean>) {
  const locks = writers.get(store) ?? new Map<string, Promise<void>>();
  writers.set(store, locks);
  const result = (locks.get(id) ?? Promise.resolve()).then(write);
  function release() {
    if (locks.get(id) === pending) locks.delete(id);
  }
  const pending = result.then(release, release);
  locks.set(id, pending);
  return result;
}

export function links<F extends Fields>(
  fields: F, store: DocumentStore, loaders: Loaders<F>,
  read: (id: string) => Promise<(object & { id: string }) | null>,
): LinkCommands<F> {
  const plan = createPlanner(fields, loaders);
  function update(owner: string, key: Key<F>, target: string, adding: boolean) {
    return serialize(store, owner, async () => {
      const relation = fields[key];
      function fail(message: string): never {
        throw { code: 'INVALID_RELATION', message, path: '$.' + key,
          help: 'Check the owner, target and relation, then retry with current data.' };
      }
      if (!(relation instanceof Relation) || typeof target !== 'string') return fail('Invalid link');
      const source: string = relation.source ?? key;
      const previous = await read(owner);
      if (!previous || previous.id !== owner) return fail('Missing relation owner');
      const value = (previous as Record<string, unknown>)[source];
      const many = relation.mode === 'many';
      const ids: string[] = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
      if (adding) {
        // Resolve through the same scoped loader used by reads, also for foreign models.
        await plan([key])([{ raw: { [source]: many ? [target] : target }, entity: {} }]);
      }
      if (ids.includes(target) === adding) return false;
      if (!many && adding && ids.length) return fail('Unlink the previous target first');
      const next = many ? (adding ? [...ids, target] : ids.filter(id => id !== target)) : adding ? target : null;
      const row = { ...previous, [source]: next };
      const changed = 'replaceIfCurrent' in store && typeof store.replaceIfCurrent === 'function'
        ? await store.replaceIfCurrent(owner, previous, row)
        : await store.replace(owner, row);
      if (!changed) return fail('Owner disappeared or changed while updating the link');
      return true;
    });
  }
  return {
    link: (owner, key, target) => update(owner, key, target, true),
    unlink: (owner, key, target) => update(owner, key, target, false),
  };
}
