import { invalidField } from '@faehq/core/service';
import { compile, Relation, type Fields } from './fields.js';
import type { Loader } from './selection.js';

type Row = { raw: Record<string, unknown>; entity: Record<string, unknown> };
type Loaders = { [key: string]: Loader | { load: Loader; relations: Loaders } | undefined };
type Batch = (parents: Row[], signal?: AbortSignal) => Promise<void>;

function fail(path: string, message: string): never {
  throw {
    code: 'INVALID_RELATION', path, message,
    help: 'Use a declared relation and supply one validated row per requested id.',
  };
}

function queryEntries(query: unknown, path: string): [string, unknown][] {
  if (Array.isArray(query) && query.every(key => typeof key === 'string')) {
    return Array.from(new Set<string>(query), key => [key, true]);
  }
  if (!query || typeof query !== 'object' || Array.isArray(query)) fail(path, 'Expected a relation selection');
  return Object.entries(query);
}

function page(value: unknown, many: boolean, path: string) {
  if (value === true) return { offset: 0 };
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'Expected relation options');
  const allowed = many ? ['offset', 'limit', 'include'] : ['include'];
  if (Object.keys(value).some(k => !allowed.includes(k))) fail(path, 'Invalid relation option');
  const { offset = 0, limit, include } = value as { offset?: number; limit?: number; include?: unknown };
  for (const n of [offset, limit]) {
    if (n !== undefined && (!Number.isSafeInteger(n) || n < 0)) fail(path, 'Use a nonnegative integer for offset and limit');
  }
  return { offset, limit, include };
}

/** A batch belongs to one selected path. Descendants receive all unique rows for that path together. */
export function createPlanner(root: Fields, loaders: Loaders) {
  const schemas = new WeakMap<Fields, ReturnType<typeof compile<Fields>>>();
  function plan(fields: Fields, sources: Loaders, query: unknown, path: string, depth: number): Batch {
    if (depth > 4) fail(path, 'Select at most four levels of relationships');
    const batches = queryEntries(query, path).map(([key, value]): Batch => {
      const relation = fields[key];
      const location = path + '.' + key;
      if (!(relation instanceof Relation)) fail(location, 'Unknown relation ' + key);
      const many = relation.mode === 'many';
      const { offset, limit, include } = page(value, many, location);
      const source = Object.hasOwn(sources, key) ? sources[key] : undefined;
      const loader = typeof source === 'function' ? source : source?.load;
      const nested = typeof source === 'object' ? source.relations : relation.target ? {} : sources;
      const targetFields: Fields = relation.target?.().fields ?? fields;
      const children = include === undefined ? undefined : plan(targetFields, nested, include, location, depth + 1);
      const target = schemas.get(targetFields) ?? compile(targetFields);
      schemas.set(targetFields, target);

      return async (parents, signal) => {
        signal?.throwIfAborted();
        const idsByParent = parents.map(({ raw }) => {
          const ids = raw[relation.source ?? key];
          if (!Array.isArray(ids)) return typeof ids === 'string' ? [ids] : [];
          return ids.slice(offset, limit === undefined ? undefined : offset + limit) as string[];
        });
        const unique = new Set(idsByParent.flat());
        const byId = new Map<string, Row>();
        if (unique.size) {
          if (!loader) fail(location, 'Missing loader for ' + key);
          const rows = await loader([...unique], signal);
          signal?.throwIfAborted();
          for (const [index, row] of rows.entries()) {
            const parsed = await target.schema.safeParseAsync(row);
            signal?.throwIfAborted();
            if (!parsed.success) {
              const issue = parsed.error.issues[0];
              const failure = invalidField('INVALID_RELATION', issue.message, row, issue.path,
                'expected' in issue && typeof issue.expected === 'string' ? issue.expected : undefined);
              const prefix = location + (many ? '[' + index + ']' : '');
              const full = prefix + failure.path!.slice(1);
              throw { ...failure, path: full, help: failure.help?.replace(failure.path!, () => full) };
            }
            const entity = target.map(parsed.data);
            const id = entity.id;
            if (typeof id !== 'string' || !unique.has(id) || byId.has(id)) fail(location, 'Unexpected or duplicate related id');
            byId.set(id, { entity, raw: parsed.data });
          }
          if (unique.size !== byId.size) fail(location, 'Missing related row');
          if (children) await children([...byId.values()], signal);
        }
        parents.forEach(({ entity }, index) => {
          const ids = idsByParent[index];
          entity[key] = many ? ids.map(id => byId.get(id)!.entity) : byId.get(ids[0])?.entity ?? null;
        });
      };
    });
    return async (parents, signal) => { await Promise.all(batches.map(batch => batch(parents, signal))); };
  }

  return (query: unknown) => plan(root, loaders, query, '$', 1);
}
