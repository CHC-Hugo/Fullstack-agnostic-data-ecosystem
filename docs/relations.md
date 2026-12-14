# Read and write relationships

Start with [an Entity declaration](entity-declarations.md). A relation stores
an ID or an ordered list of IDs on the raw row. The Entity Service expands
only the paths you request. The Repository manages link changes.

## Try a two-level selection

After `npm ci` and `npm run build`, save this example as a local `.mjs` file in
the project root and run it with Node.js 22.13 or later.

```js
import { defineEntity, field } from '@faehq/entity';
import { createSqliteRelationStore } from '@faehq/adapter-sqlite';

const Person = defineEntity('Person', {
  id: field.string(),
  name: field.string(),
  friends: field.many().from('friend_ids'),
});

const store = createSqliteRelationStore(':memory:', 'person', ['friend_ids']);
const { repository, service, disconnect } = Person.adapter(store);
try {
  await repository.create({ id: 'a', name: 'Ada' });
  await repository.create({ id: 'b', name: 'Bo' });
  await repository.create({ id: 'c', name: 'Cam' });
  await repository.link('a', 'friends', 'b');
  await repository.link('b', 'friends', 'c');
  await repository.link('c', 'friends', 'a');

  const ada = await service.fetch('a', {
    include: { friends: { offset: 0, limit: 10, include: ['friends'] } },
  });
  console.log(ada.friends[0].friends[0].name); // Cam
  await repository.unlink('b', 'friends', 'c');
} finally {
  await disconnect();
}
```

Use `service.including({ friends: { limit: 10, include: ['friends'] } })`
to subscribe to the same shape from a framework binding. A selection may
specify up to four levels. Traversal stops at the last selected level,
including when an ID appears again. Use a literal query or `as const`
to retain precise TypeScript field inference.

Offsets start at zero. Limits and offsets apply to each parent independently
and must be nonnegative safe integers. They only apply to many-valued
relations. Pages slice the IDs in memory before loading related documents.
This still reads the parent ID lists. Set explicit limits on high-fanout
paths. Each path loads one batch of unique IDs across all its parents,
then restores the order within each parent's page. An empty page needs no
batch query.

## Select a different model

Use a lazy target for another model. Within the scope of a loader, self
references inherit that model's loaders. Crossing to another model requires
its own loaders for any requested descendants. This keeps unrelated loaders
with the same field name separate.

```ts
const Team = defineEntity('Team', {
  id: field.string(),
  members: field.many(() => Person).from('member_ids'),
});
declare function readTeam(id: string, signal?: AbortSignal): Promise<unknown>;
declare function readPeople(ids: string[], signal?: AbortSignal): Promise<unknown[]>;
const teams = Team.service({ fetchRaw: readTeam }, {
  members: { load: readPeople, relations: { friends: readPeople } },
});
const team = await teams.fetch('team-1', {
  include: { members: { limit: 10, include: { friends: { limit: 5 } } } },
});
```

Each loader must enforce authorization and return one raw row per requested
ID. Invalid references reject the selection with `INVALID_RELATION`.
Propagate the optional signal to network transports. Cancelling a selection
also prevents loading the next level.

## Mutation guarantees

`repository.link(owner, field, target)` validates the target through the
same scoped loader as a read. It returns true when it writes a new edge.
Repeating a link or removing an absent edge returns false. A single-valued
relation requires unlinking the old target before linking a different one.
Unlinking skips the target lookup so a dangling edge can be repaired. Each
command updates a single owner. Authorize writes separately. Reciprocal
links require two commands, which are not atomic together.

| Storage | Guarantees |
| --- | --- |
| Document adapters | Link commands serialize by owner within one store instance. Coordinate direct repository writes, other connections and other processes separately. Full replacement bypasses target lookups. |
| SQLite relation store | For configured many-valued self references, foreign keys enforce both endpoints, deletion cascades to edges and duplicate edges are rejected. Writes replace the node and its ordered links in one transaction. A stale link command rejects with `INVALID_RELATION` if another connection changed the owner. Read fresh data before retrying. |

The SQLite relation store uses separate `fae_nodes`, `fae_edges` and
`fae_relation_sets` tables. Configure it with the raw names of self-referencing
ID arrays only. Missing arrays read back as empty lists. The field set for
a kind is fixed on first use. Existing `fae_documents` rows need an explicit
migration. Scalar references and foreign-model relations stay in the JSON
payload and do not gain database foreign keys.
