import { createEntityService, type DataProvider } from '@fae/core';
import { compile, type Fields, type Raw, type Values } from './fields.js';
import { selection } from './selection.js';
import type { Loaders, Selection } from './selection.js';

export { field } from './fields.js';
export type EntityOf<D extends { fields: Fields }> = Values<D['fields']>;
export type RawOf<D extends { fields: Fields }> = Raw<D['fields']>;

export function defineEntity<F extends Fields>(name: string, fields: F) {
  return new Definition(name, fields);
}

class Definition<F extends Fields> {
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
}
