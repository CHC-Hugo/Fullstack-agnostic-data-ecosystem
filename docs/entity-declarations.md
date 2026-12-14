# Declare and extend an Entity

After `npm ci` and `npm run build`, run `node examples/friends.mjs`.
The [example](../examples/friends.mjs) writes two members to a temporary SQLite
store and fetches Ada twice. Only the second result includes Bo. The cycle
stops there even though Bo also lists Ada.

## Start with a model you own

```ts
import { defineEntity, field, type EntityOf, type RawOf } from '@faehq/entity';

const User = defineEntity('User', {
  id: field.string(),
  name: field.string().min(1).max(80).from('display_name'),
  email: field.email(),
  phone: field.string().optional(),
});

const SocialUser = User.extend({ friends: field.many().from('friend_ids') });
type UserRow = RawOf<typeof SocialUser>;
type Profile = EntityOf<typeof SocialUser>;
const Card = SocialUser.pick('id', 'name');
const WithoutPhone = User.omit('phone');
```

`extend`, `pick` and `omit` return new definitions. An extension can override
a field. `from` names a key in a provider response. Here a row has
`display_name` and optional `friend_ids`. The mapped profile exposes `name`
and omits unrequested relations. Extra provider keys are excluded from
the mapped result. Projections do not enforce authorization. Restrict
access at the data source, including in batch loaders.

Use `field.string()`, `email()`, `uuid()`, `datetime()`, `number()`,
`integer()`, `boolean()`, `enum(['active', 'paused'])`, `array(field.string())`
and `object({ bio: field.string() })` through the same `field` namespace.
Apply numeric or string bounds before aliases, defaults or optionality.
Use `field.custom(zodSchema)` for additional validation. Use synchronous,
JSON-compatible schemas for storage. Custom transforms and refinements
may have no portable JSON Schema representation.

## Load a relationship explicitly

```ts
import { createSqliteDocumentStore } from '@faehq/adapter-sqlite';

const db = SocialUser.adapter(createSqliteDocumentStore(':memory:', 'social_user'));
try {
  await db.repository.create({ id: 'b', display_name: 'Bo', email: 'b@example.com' });
  await db.repository.create({
    id: 'a', display_name: 'Ada', email: 'a@example.com', friend_ids: ['b'],
  });
  const plain = await db.service.fetch('a');
  const social = await db.service.fetch('a', { include: ['friends'] });
  console.log(plain.name, social.friends[0]?.name);
} finally {
  await db.disconnect();
}
```

Use one document store kind per model. The [four adapters](integrations.md#orders)
share this API. A document must have a string `id`. The repository validates
and persists raw input. A replacement overwrites the entire document, so
keep projections read-only. Never use an untrusted request body directly
as a write. Existing User tables and their columns stay unchanged.

`field.many()` points back to the current declaration. A missing list
loads as an empty array. `field.one()` loads a single row or null for an
absent reference. A document adapter supplies batch reads for these
self references. One batch per requested relation deduplicates IDs and
restores the original order. A dangling ID, duplicate response or
unexpected row rejects the fetch with `INVALID_RELATION`. Each edge is
directional. Write the reverse edge separately for reciprocal friendships.
See [Read and write relationships](relations.md) for nested selections,
per-parent pagination, link commands and transactional SQLite join tables.

For another model, declare a lazy target and supply a scoped loader.
This also works with any HTTP provider.

```ts
const Team = defineEntity('Team', {
  id: field.string(),
  lead: field.one(() => User).from('lead_id'),
});

declare function readTeam(id: string, signal?: AbortSignal): Promise<unknown>;
declare function readUsers(ids: string[], signal?: AbortSignal): Promise<unknown[]>;
const teams = Team.service({ fetchRaw: readTeam }, { lead: readUsers });
const withLead = teams.including('lead');
const stop = withLead.subscribe('team-1', state => console.log(state.data?.lead?.name));
// Call stop() on unmount or let a framework binding own the subscription.
```

Return raw rows containing string IDs from the loader. It receives an
optional abort signal. Pass the service returned by `including` to the
existing framework bindings. Create it once per provider and authorization
context. No related data is cached.

## Share the raw contract

```sh
npm run contract:export -- examples/member.mjs dist/member.json
```

The [Member definition](../examples/member.mjs) exports a JSON object
schema with an optional array of string IDs. Reference fields include
`x-fae-relation` with value `one` or `many`. Each backend can load that
trusted local schema without adding a built-in name. Validate the raw
response before mapping. The frontend owns the expansion request.

- Python can call `load_contract(path).validate(payload)` from
  [fae_contracts.py](../python/fae_contracts.py).
- .NET can reuse `Contracts.Compile(File.ReadAllText(path))` or pipe one
  JSON document to `Fae.Contracts --schema dist/member.json`.
- Run `python python/verify_custom.py dotnet/bin/Release/net10.0/Fae.Contracts`
  after the [integration setup](integrations.md#net-10). Append `.exe` on Windows.

Portable validation checks data shape. It does not create database columns,
resolve relationships or apply TypeScript defaults. Unsupported schema
features still require manual review by the compatibility CLI.
