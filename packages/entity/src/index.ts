import type { DataProvider } from '@faehq/core';
import { createEntityService } from '@faehq/core/service';
import { documentRepository, repositoryProvider, type DocumentStore } from '@faehq/core/repository';
import { compile, Relation, type Fields, type Raw, type Values } from './fields.js';
import { selection } from './selection.js';
import { links, type LinkCommands } from './links.js';
import type { Loaders, Selection } from './selection.js';

export { field } from './fields.js';
export type { Column, Bounded, Relation, Fields } from './fields.js';
export type { Loader, Loaders, Selection, Include } from './selection.js';
export type { LinkCommands } from './links.js';
export type EntityOf<D extends { fields: Fields }> = Values<D['fields']>;
export type RawOf<D extends { fields: Fields }> = Raw<D['fields']>;

export interface EntityAdapter<F extends Fields> {
  service: Selection<F>;
  provider: DataProvider<unknown>;
  repository: ReturnType<typeof documentRepository<Raw<F> & { id: string }>> & LinkCommands<F>;
  disconnect(): Promise<void>;
}

export function defineEntity<F extends Fields>(name: string, fields: F) {
  return new Definition(name, fields);
}

export class Definition<F extends Fields> {
  private readonly compiled;
  readonly fields: F;

  constructor(readonly name: string, fields: F) {
    if (!name.trim()) throw new Error('An entity needs a name');
    this.fields = Object.freeze({ ...fields });
    this.compiled = compile(this.fields);
  }

  extend<E extends Fields>(extra: E) {
    return defineEntity(this.name, { ...this.fields, ...extra } as Omit<F, keyof E> & E);
  }

  pick<K extends keyof F & string>(...keys: K[]) {
    const selected = keys.map(key => {
      if (!Object.hasOwn(this.fields, key)) throw new Error('Unknown field ' + key);
      return [key, this.fields[key]];
    });
    return defineEntity(this.name, Object.fromEntries(selected) as Pick<F, K>);
  }

  omit<K extends keyof F & string>(...keys: K[]) {
    const kept = Object.keys(this.fields).filter(key => !keys.includes(key as K));
    return this.pick(...kept as Exclude<keyof F & string, K>[]);
  }

  toJSONSchema(): Record<string, unknown> {
    return { ...this.compiled.schema.toJSONSchema({ io: 'input', target: 'draft-2020-12' }), title: this.name };
  }

  service(provider: DataProvider<unknown>, loaders: Loaders<F> = {}): Selection<F> {
    const { schema, map } = this.compiled;
    const read = createEntityService({ contract: schema, provider, toEntity: raw => raw });
    return selection(this.fields, read, map, loaders);
  }

  adapter(store: Raw<F> extends { id: string } ? DocumentStore : never, loaders: Loaders<F> = {}): EntityAdapter<F> {
    const { schema } = this.compiled;
    if (!Object.hasOwn(schema.shape, 'id')) throw new Error('Document storage requires an id');
    const repository = documentRepository(store, value => {
      // Keep wire values in storage. Defaults and transforms belong to the read model.
      schema.parse(value);
      if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string') {
        throw new Error('Document storage requires a string id');
      }
      return value as Raw<F> & { id: string };
    });
    const provider = repositoryProvider(this.name, { findById: id => store.get(id) });
    const batches: Record<string, (ids: string[]) => Promise<unknown[]>> = {};
    for (const [key, column] of Object.entries(this.fields)) {
      if (column instanceof Relation && !column.target && store.getMany) {
        batches[key] = store.getMany.bind(store);
      }
    }
    const sources = { ...batches, ...loaders };
    const service = this.service(provider, sources);
    const commands = links(this.fields, store, sources, repository.findById);
    return { service, repository: { ...repository, ...commands }, provider, disconnect: repository.disconnect };
  }
}
