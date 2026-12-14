import { createEntityService, invalidField, type EntityService } from '@fae/core/service';
import { compile, Relation, type Fields, type Target, type Values } from './fields.js';

type Key<F extends Fields> = {
  [K in keyof F]: F[K] extends { mode: 'one' | 'many' } ? K : never
}[keyof F] & string;
type Related<F extends Fields, R> = R extends Relation<infer M, infer D, infer S>
  ? D extends Target ? Values<D['fields']> : Values<F> : never;
type Expanded<F extends Fields, K extends Key<F>> = {
  [P in K]: F[P] extends { mode: 'many' } ? Related<F, F[P]>[] : Related<F, F[P]> | null
};
type Loaded<F extends Fields, K extends readonly Key<F>[]> = Values<F> &
  (number extends K['length'] ? Partial<Expanded<F, K[number]>> : Expanded<F, K[number]>);
type Loader = (ids: string[], signal?: AbortSignal) => Promise<readonly unknown[]>;
export type Loaders<F extends Fields> = Partial<Record<Key<F>, Loader>>;
export interface Selection<F extends Fields> extends EntityService<Values<F>> {
  fetch(id: string, signal?: AbortSignal): Promise<Values<F>>;
  fetch<const K extends readonly Key<F>[]>(id: string, options: { include: K; signal?: AbortSignal }): Promise<Loaded<F, K>>;
  including<const K extends readonly Key<F>[]>(...keys: K): EntityService<Loaded<F, K>>;
}

function fail(key: string, message: string): never {
  throw { code: 'INVALID_RELATION', path: '$.' + key, message,
    help: 'Provide one validated row per requested id in the ' + key + ' batch loader.' };
}

export function selection<F extends Fields>(
  fields: F, read: EntityService<Record<string, unknown>>,
  map: (raw: Record<string, unknown>) => Values<F>, loaders: Loaders<F>,
): Selection<F> {
  const base = createEntityService({ provider: { fetchRaw: read.fetch }, toEntity: map });
  const targets = new Map<string, ReturnType<typeof compile<Fields>>>();
  async function expand(key: Key<F>, raw: Record<string, unknown>, signal?: AbortSignal) {
    const relation = fields[key];
    if (!(relation instanceof Relation)) fail(key, 'Unknown relation ' + key);
    const value = raw[relation.source ?? key];
    const ids: string[] = value == null ? [] : Array.isArray(value) ? value : [value];
    if (!ids.length) return relation.mode === 'many' ? [] : null;
    const loader = loaders[key];
    if (!loader) fail(key, 'Missing loader for ' + key);
    const unique = new Set(ids);
    const rows = await loader([...unique], signal);
    signal?.throwIfAborted();
    let target = targets.get(key);
    if (!target) {
      target = compile(relation.target?.().fields ?? fields);
      targets.set(key, target);
    }
    const byId = new Map<string, unknown>();
    for (const [index, row] of rows.entries()) {
      const parsed = await target.schema.safeParseAsync(row);
      signal?.throwIfAborted();
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const many = relation.mode === 'many';
        throw invalidField('INVALID_RELATION', issue.message, { [key]: many ? rows : row },
          [key, ...(many ? [index] : []), ...issue.path],
          'expected' in issue && typeof issue.expected === 'string' ? issue.expected : undefined);
      }
      const entity = target.map(parsed.data) as Record<string, unknown>;
      const id = entity.id;
      if (typeof id !== 'string' || !unique.has(id) || byId.has(id)) fail(key, 'Unexpected or duplicate related id');
      byId.set(id, entity);
    }
    if (unique.size !== byId.size) fail(key, 'Missing related row');
    return relation.mode === 'many' ? ids.map(id => byId.get(id)) : byId.get(ids[0]);
  }
  function including<const K extends readonly Key<F>[]>(...include: K): EntityService<Loaded<F, K>> {
    const keys = [...new Set(include)];
    return createEntityService({
      provider: {
        async fetchRaw(id, signal) {
          const raw = await read.fetch(id, signal);
          const extra = await Promise.all(keys.map(async key => [key, await expand(key, raw, signal)] as const));
          return { ...map(raw), ...Object.fromEntries(extra) } as Loaded<F, K>;
        },
      },
      toEntity: value => value,
    });
  }
  function fetch(id: string, options?: AbortSignal | { include: readonly Key<F>[]; signal?: AbortSignal }) {
    if (!options || !('include' in options)) return base.fetch(id, options);
    return including(...options.include).fetch(id, options.signal);
  }
  return { subscribe: base.subscribe, fetch, including } as Selection<F>;
}
