import { createEntityService, type EntityService } from '@faehq/core/service';
import { type Fields, type Relation, type Target, type Values } from './fields.js';
import { createPlanner } from './batch.js';

type Key<F extends Fields> = {
  [K in keyof F]: F[K] extends { mode: 'one' | 'many' } ? K : never
}[keyof F] & string;

type Destination<F extends Fields, R> = R extends Relation<infer M, infer D, infer S>
  ? D extends Target ? D['fields'] : F : never;

type Previous = [never, 0, 1, 2, 3];
type Options<F extends Fields, K extends Key<F>, D extends number> =
  (F[K] extends { mode: 'many' } ? { limit?: number; offset?: number } : { limit?: never; offset?: never }) &
  { include?: Include<Destination<F, F[K]>, Previous[D]> };

export type Include<F extends Fields, D extends number = 4> =
  D extends 0 ? never : readonly Key<F>[] | { [K in Key<F>]?: true | Options<F, K, D> };

type Child<F extends Fields, V> = V extends { include: infer I }
  ? Loaded<F, I> : Values<F>;
type Expanded<F extends Fields, I, K extends Key<F>> = {
  [P in K]: F[P] extends { mode: 'many' }
    ? Child<Destination<F, F[P]>, P extends keyof I ? I[P] : true>[]
    : Child<Destination<F, F[P]>, P extends keyof I ? I[P] : true> | null
};
type Loaded<F extends Fields, I> = Values<F> & (
  I extends readonly Key<F>[]
    ? number extends I['length'] ? Partial<Expanded<F, I, I[number]>> : Expanded<F, I, I[number]>
    : Expanded<F, I, keyof I & Key<F>>
);

export type Loader = (ids: string[], signal?: AbortSignal) => Promise<readonly unknown[]>;
export type Loaders<F extends Fields> = {
  [K in Key<F>]?: Loader | { load: Loader; relations: Loaders<Destination<F, F[K]>> }
};

export interface Selection<F extends Fields> extends EntityService<Values<F>> {
  fetch(id: string, signal?: AbortSignal): Promise<Values<F>>;
  fetch<const I extends Include<F>>(id: string, options: { include: I; signal?: AbortSignal }): Promise<Loaded<F, I>>;
  including<const K extends readonly Key<F>[]>(...keys: K): EntityService<Loaded<F, K>>;
  including<const I extends Include<F>>(query: I): EntityService<Loaded<F, I>>;
}

export function selection<F extends Fields>(
  fields: F, read: EntityService<Record<string, unknown>>,
  map: (raw: Record<string, unknown>) => Values<F>, loaders: Loaders<F>,
): Selection<F> {
  const base = createEntityService({ provider: { fetchRaw: read.fetch }, toEntity: map });
  const plan = createPlanner(fields, loaders);
  function including(...args: unknown[]) {
    const query = args.length === 1 && typeof args[0] === 'object' ? args[0] : args;
    const expand = plan(query);
    return createEntityService({
      provider: {
        async fetchRaw(id, signal) {
          const raw = await read.fetch(id, signal);
          const entity = map(raw);
          await expand([{ raw, entity }], signal);
          return entity;
        },
      },
      toEntity: value => value,
    });
  }
  async function fetch(id: string, options?: AbortSignal | { include: Include<F>; signal?: AbortSignal }) {
    if (!options || !('include' in options)) return base.fetch(id, options);
    return including(options.include).fetch(id, options.signal);
  }
  return { subscribe: base.subscribe, fetch, including } as Selection<F>;
}
