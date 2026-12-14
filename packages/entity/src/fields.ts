import { z } from 'zod';

export class Column<S extends z.ZodType, K extends string = never> {
  constructor(readonly schema: S, readonly source?: K) {}
  from<N extends string>(key: N) { return new Column(this.schema, key); }
  optional() { return new Column(this.schema.optional(), this.source); }
  default(value: Exclude<z.output<S>, undefined>) {
    return new Column(this.schema.default(value), this.source);
  }
}

export class Bounded<S extends z.ZodString | z.ZodNumber> extends Column<S> {
  min(value: number): Bounded<S> { return new Bounded(this.schema.min(value) as S); }
  max(value: number): Bounded<S> { return new Bounded(this.schema.max(value) as S); }
}

export type Fields = Record<string, { schema: z.ZodType; source?: string }>;
export type Target = { fields: Fields };
const references = {
  many: z.array(z.string()).optional().meta({ 'x-fae-relation': 'many' }),
  one: z.string().nullish().meta({ 'x-fae-relation': 'one' }),
};
export class Relation<M extends 'many' | 'one', D extends Target | undefined, K extends string = never> {
  readonly schema: (typeof references)[M];
  constructor(readonly mode: M, readonly target?: () => D, readonly source?: K) {
    this.schema = references[mode];
  }
  from<N extends string>(key: N) { return new Relation(this.mode, this.target, key); }
}
type Simplify<T> = { [K in keyof T]: T[K] };
type Optional<T> = Simplify<{
  [K in keyof T as undefined extends T[K] ? never : K]: T[K]
} & {
  [K in keyof T as undefined extends T[K] ? K : never]?: T[K]
}>;
export type Values<F extends Fields> = Optional<{
  [K in keyof F as F[K] extends { mode: string } ? never : K]: z.output<F[K]['schema']>
}>;
export type Raw<F extends Fields> = Optional<{
  [K in keyof F as [F[K]['source']] extends [undefined] ? K : NonNullable<F[K]['source']>]: z.input<F[K]['schema']>
}>;

function checkKey(key: string) {
  if (!key || ['__proto__', 'prototype', 'constructor'].includes(key)) {
    throw new Error('Invalid field name ' + key);
  }
}

export function compile<F extends Fields>(fields: F) {
  const shape: Record<string, z.ZodType> = {};
  const entries = Object.entries(fields).map(([name, column]) => {
    const key = column.source ?? name;
    checkKey(name);
    checkKey(key);
    if (Object.hasOwn(shape, key)) throw new Error('Duplicate input field ' + key);
    shape[key] = column.schema;
    return [name, key, column instanceof Relation] as const;
  });
  const schema = z.object(shape);
  function map(data: Record<string, unknown>): Values<F> {
    return Object.fromEntries(entries.filter(([, key, relation]) => !relation && Object.hasOwn(data, key))
      .map(([name, key]) => [name, data[key]])) as Values<F>;
  }
  return { schema, map };
}

export const field = {
  many: <D extends Target | undefined = undefined>(target?: () => D) => new Relation('many', target),
  one: <D extends Target | undefined = undefined>(target?: () => D) => new Relation('one', target),
  string: () => new Bounded(z.string()),
  email: () => new Column(z.email()),
  uuid: () => new Column(z.uuid()),
  datetime: () => new Column(z.iso.datetime({ offset: true })),
  number: () => new Bounded(z.number()),
  integer: () => new Bounded(z.int()),
  boolean: () => new Column(z.boolean()),
  enum: <const T extends [string, ...string[]]>(values: T) => new Column(z.enum(values)),
  array: <S extends z.ZodType>(item: Column<S>) => new Column(z.array(item.schema)),
  object: <F extends Fields>(fields: F) => {
    const { schema, map } = compile(fields);
    return new Column(schema.transform(map) as z.ZodType<Values<F>, Raw<F>>);
  },
  custom: <S extends z.ZodType>(schema: S) => new Column(schema),
};
