# Fullstack-Agnostic Data Ecosystem (FAE)

Publishable TypeScript monorepo SDK — shared data contracts and stack adapters.

Write Entity logic once in `@fae/core` and bind it to React, Vue, Angular or Svelte. Database adapters implement the User contract for MySQL, MongoDB, PostgreSQL and SQLite. Export Raw Entity definitions as JSON Schema for other stacks and check proposed changes against versioned contracts.

![CI](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/actions/workflows/ci.yml/badge.svg)

> Domain vocabulary: see [`CONTEXT.md`](./CONTEXT.md). Hard decisions: see [`docs/adr/`](./docs/adr/).

## Why FAE?

| Traditional approach | FAE approach |
| --- | --- |
| Rewrite fetch + state logic per framework | Implement once as an **Entity Service** in `@fae/core` |
| Duplicate DTO mapping in every app | Centralize **Raw Entity → Entity** transforms in core |
| Tight coupling to a single stack | Swap **Adapters** without changing business logic |
| Different DB access code per store | Shared **Raw Entity** + **Repository** / **Data Provider** contracts |

## Architecture

```mermaid
flowchart TB
    subgraph databases [Database Adapters]
        MySQL[MySQL]
        MongoDB[MongoDB]
        PostgreSQL[PostgreSQL]
        SQLite[SQLite]
    end

    subgraph api [Consumer API - your code]
        Routes[HTTP routes / BFF]
    end

    subgraph core ["@fae/core"]
        Entity[Entity and Raw Entity]
        EntityService[Entity Service]
        Transform[toEntity transforms]
    end

    subgraph frontends [Frontend Adapters]
        React[React]
        Vue[Vue]
        Angular[Angular]
        Svelte[Svelte]
    end

    databases -->|"Repository + Data Provider"| api
    api -->|Data Provider or DIY HTTP provider| EntityService
    EntityService --> frontends
    Entity --> EntityService
    Transform --> EntityService
```

**Backend in the first milestone** means: use Database Adapters inside **your own API**. There is no separate `@fae/adapter-node` (or Java / Python / .NET) package yet.

## Packages

| Package | Status | Description |
| --- | --- | --- |
| `@fae/core` | ✅ Available | Entity Service, types, transforms, User example, `CoreDataService` facade |
| `@fae/order` | Local workspace | [Order service and storage](docs/integrations.md#orders) on all four database adapters |
| `@fae/verify` | Local workspace | [Standalone behavior checks](docs/behavior-verification.md), trace comparison and mapping proposals |
| `@fae/adapter-mysql` | ✅ Available | MySQL `UserRepository` + `UserDataProvider` |
| `@fae/adapter-mongodb` | ✅ Available | MongoDB `UserRepository` + `UserDataProvider` |
| `@fae/adapter-postgres` | Local workspace | PostgreSQL pool or connected client |
| `@fae/adapter-sqlite` | Local workspace | Built-in Node SQLite, file or memory |
| `@fae/react` | ✅ Available | `useFaeEntity`, `useUser`, `FaeProvider` |
| `@fae/vue` | ✅ Available | `useFaeEntity`, `useUser`, `FaeProvider` / plugin |
| `@fae/angular` | ✅ Available | `useFaeEntity`, `useUser`, `provideFae` |
| `@fae/svelte` | Local workspace | Svelte 5 stores and User context |
| Portable contracts | Prototype | JSON Schema export and compatibility checks for User and custom Entities |
| Official HTTP adapter | ⏳ Later | DIY `Data Provider` for now |
| Backend runtime adapters | ⏳ Deferred | Node / Java / Python / .NET official packages |

## Quick start

Use Node 22.13+ for the workspace and its built-in SQLite tests. See
[integration checks](docs/integrations.md) for the database setup, Python
examples, Svelte stores, browser checks and local MCP client.

```bash
git clone https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem.git
cd Fullstack-agnostic-data-ecosystem
npm install
npm run build
npm run typecheck
```

Copy `.env.example` to `.env` and adjust when using database adapters.

## Try a contract change

Run from the repository root after `npm install`. The first command builds core,
exports User and Order, and compares them with the tracked v1 files in
[`contracts/`](./contracts/). The last command intentionally exits 1.

```bash
npm run contract:check
npm run contract:export -- examples/order-breaking.mjs dist/breaking.json
npm run contract:diff -- contracts/order.v1.json dist/breaking.json
# error[FAE101] at $.items[].cents, expected number, actual string
```

### Define a custom Raw Entity

Use a Zod 4.6 schema to infer the mapping input and validate provider responses.
Zod is a development dependency here. Consumers bring their own parser with
`safeParseAsync` and, for export, an instance method `toJSONSchema`.
With a contract, `fetch` rejects invalid input with `INVALID_RAW_ENTITY` and
`subscribe` emits an error. The mapper receives the parsed result.

```ts
import { createEntityService, toRawSchema } from '@fae/core';
import { z } from 'zod';

const contract = z.object({ id: z.string(), total_cents: z.number() });
const orders = createEntityService({
  contract,
  provider: {
    async fetchRaw(id, signal): Promise<unknown> {
      const response = await fetch(`/orders/${encodeURIComponent(id)}`, { signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    },
  },
  toEntity: raw => ({ id: raw.id, total: raw.total_cents / 100 }),
});
const schema = toRawSchema(contract);
```

For CLI export, default-export the definition from a trusted local module like
[order.mjs](./examples/order.mjs). The export command executes that module
and overwrites its output path. It describes JSON input. Custom refinements
and transformations may only be enforced at runtime.

### Compatibility policy

CI compares User and Order against their v1 baselines. To cover another
contract, track a reviewed baseline and add its export and diff commands to
`contract:check`. Keep baselines separate from generated candidates. For an
intentional break, plan a migration before switching to a new baseline.

| Exit | Meaning |
| --- | --- |
| 0 | Compatible under this policy. Adding optional fields to open objects is allowed. |
| 1 | Potential break during a rolling upgrade. Removed fields, new required fields, changes to required status, types, numeric bounds, enum lists or extra-field policy block CI. |
| 2 | Review needed. Invalid files and unsupported schema keywords also block CI. |

The comparison walks nested objects, arrays and primitive types. It conservatively
flags even optional removals. String enum order is ignored. Unions, references,
patterns, empty enums, impossible numeric ranges and the reserved key `__proto__`
require review. A pass cannot detect semantic changes such as cents becoming dollars.

## Check a User API response

Save one JSON response per file. Run these commands from the repository root after installation.

```bash
npm run check:user -- examples/user.json
npm run check:user -- examples/user-renamed.json
```

The first file passes with an extra field. The second intentionally fails because
`email` replaced `email_address`. Pass several paths to check all files in one
run. Any failed response sets exit code 1.

The User Entity Service checks that `id`, `user_name` and `email_address` are
strings before mapping data. Invalid responses reject `fetch` with
`INVALID_USER_RAW` and make `subscribe` emit loading then error. Extra fields
are ignored. Email format is outside the scope of this check.
Services without a contract and direct Repository calls keep their existing behavior.

The core build exports the same field definitions as JSON Schema 2020-12 at
`packages/core/dist/user-raw.schema.json` (package path
`@fae/core/user-raw.schema.json`). Other stacks can validate captured responses
against this file. The check covers supplied samples only.

## Usage

### Entity Service (preferred)

Generic read + one-shot subscribe by id — the primary core API:

```typescript
import { createEntityService, createUserEntityService } from '@fae/core';

// Official User example
const users = createUserEntityService();
const user = await users.fetch('1');

const unsubscribe = users.subscribe('1', (state) => {
  // state: AsyncState<UserEntity> — loading | success | error
});

// Any custom Entity
const orders = createEntityService({
  provider: { fetchRaw: (id) => myApi.getOrderRaw(id) },
  toEntity: (raw) => ({ id: raw.id, total: raw.total_cents / 100 }),
});
```

`subscribe` is a **one-shot async load bridge** (loading → success | error), not a live cache or push feed. Lists / filters / writes stay on **Repository**.

### Selection and cancellation

React, Vue, Angular and Svelte expose the same states for a selected ID. A new ID
starts at `loading` with both data and error cleared. An empty string, `null`
or `undefined` selects `idle`. Errors clear data. Changing or clearing the ID
and disposing the binding unsubscribe the previous selection. Late responses
cannot overwrite the current result, even after switching from A to B to A.

Each subscription owns an AbortSignal. Forward the optional second argument of
`fetchRaw` or `fetchRawUser` to the transport to stop work on unsubscribe.
Providers that ignore the signal can finish their work, but the service
discards their result. For direct requests use `service.fetch(id, signal)`.
Cancellation rejects with code `ABORTED` when the provider settles.

### CoreDataService (compatibility facade)

Thin User-oriented wrapper kept for existing call sites. Prefer Entity Service for new code:

```typescript
import { CoreDataService } from '@fae/core';

const service = new CoreDataService();
const user = await service.fetchUser('1');
// same as service.user.fetch('1')
```

### Default mock provider

If you omit a Data Provider, core uses an in-memory **mock** User provider (Alice / Bob) so frontend adapters work zero-config. This is simulation — not production persistence.

### React adapter

```tsx
import { CoreDataService } from '@fae/core';
import { FaeProvider, useUser, useFaeEntity } from '@fae/react';

function UserProfile({ id }: { id: string }) {
  const { status, data, error } = useUser(id);

  if (status === 'loading') return <p>Loading…</p>;
  if (status === 'error') return <p>{error?.message}</p>;
  if (!data) return null;

  return (
    <div>
      <h1>{data.name}</h1>
      <p>{data.email}</p>
    </div>
  );
}

export function App() {
  return (
    <FaeProvider>
      <UserProfile id="1" />
    </FaeProvider>
  );
}

// Custom provider (e.g. MySQL / MongoDB Data Provider on the server, or DIY HTTP)
const service = new CoreDataService({ provider: myProvider });

export function AppWithCustomService() {
  return (
    <FaeProvider service={service}>
      <UserProfile id="1" />
    </FaeProvider>
  );
}
```

| Export | Description |
| --- | --- |
| `useFaeEntity(service, id)` | Generic bridge for any Entity Service |
| `useUser(id)` | User example over `useFaeEntity` |
| `FaeProvider` | Injects User-oriented `CoreDataService` (convenience entry) |
| `useFaeService()` | Read the provider service |

Custom Entities: pass an `EntityService` into `useFaeEntity` — the provider is not a multi-entity registry.

### Vue adapter

```ts
import { createApp } from 'vue';
import { createFaePlugin, useUser } from '@fae/vue';

const app = createApp(App);
app.use(createFaePlugin());
app.mount('#app');

// in a component setup():
const state = useUser('1');
```

Same semantics as React: `useFaeEntity`, `useUser`, provider/plugin. Names follow Vue conventions.

### Angular adapter

```ts
import { bootstrapApplication } from '@angular/platform-browser';
import { provideFae, useUser } from '@fae/angular';

bootstrapApplication(AppComponent, {
  providers: [provideFae()],
});

// in an injection context:
const state = useUser('1');
```

Same semantics: `useFaeEntity`, `useUser`, `provideFae` / `useFaeService`.

### MySQL adapter

Initialize schema (`packages/adapter-mysql/schema/mysql.sql`), then:

```typescript
import { CoreDataService } from '@fae/core';
import { createMysqlAdapter, mysqlConfigFromEnv } from '@fae/adapter-mysql';

const { provider, repository, disconnect } = createMysqlAdapter(mysqlConfigFromEnv());

const service = new CoreDataService({ provider });
const user = await service.fetchUser('1');

const all = await repository.findAll();

await disconnect();
```

| Variable | Default | Description |
| --- | --- | --- |
| `MYSQL_HOST` | `localhost` | MySQL host |
| `MYSQL_PORT` | `3306` | MySQL port |
| `MYSQL_USER` | `root` | MySQL user |
| `MYSQL_PASSWORD` | _(empty)_ | MySQL password |
| `MYSQL_DATABASE` | `fae` | Database name |
| `MYSQL_TABLE` | `users` | Users table name |

### MongoDB adapter

Documents store **Raw Entity** field names (`user_name`, `email_address`) so the boundary matches MySQL:

```typescript
import { createUserEntityService } from '@fae/core';
import { createMongodbAdapter, mongodbConfigFromEnv } from '@fae/adapter-mongodb';

const { provider, repository, disconnect } = createMongodbAdapter(mongodbConfigFromEnv());

const users = createUserEntityService({ provider });
const user = await users.fetch('1');

await disconnect();
```

| Variable | Default | Description |
| --- | --- | --- |
| `MONGODB_URI` | `mongodb://localhost:27017` | Connection URI |
| `MONGODB_DATABASE` | `fae` | Database name |
| `MONGODB_COLLECTION` | `users` | Collection name |

### Custom HTTP Data Provider

No official HTTP adapter package in the first milestone. Implement a Data Provider yourself:

```typescript
import { createUserEntityService, type UserDataProvider } from '@fae/core';

const httpProvider: UserDataProvider = {
  async fetchRawUser(id, signal) {
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json(); // must match UserEntityRaw
  },
};

const users = createUserEntityService({ provider: httpProvider });
```

Typical full-stack flow:

```text
Browser → DIY HTTP Data Provider → your API → Database Adapter → MySQL / MongoDB
```

## Core concepts

### Entity (camelCase — consumer contract)

```typescript
interface UserEntity {
  id: string;
  name: string;
  email: string;
}
```

### Raw Entity (snake_case — DB / transport contract)

```typescript
interface UserEntityRaw {
  id: string;
  user_name: string;
  email_address: string;
}
```

Core maps Raw Entity → Entity via `toUserEntity()` (or your `toEntity` for custom Entities).

### AsyncState\<T\>

Unified async state for all frontend adapters:

```typescript
type AsyncStatus = 'idle' | 'loading' | 'success' | 'error';

interface AsyncState<T> {
  status: AsyncStatus;
  data: T | null;
  error: CoreDataError | null;
}
```

### UserRepository (Database Adapters)

```typescript
interface UserRepository {
  findById(id: string): Promise<UserEntityRaw | null>;
  findAll(): Promise<UserEntityRaw[]>;
  create(data: UserEntityRaw): Promise<UserEntityRaw>;
  update(id: string, data: Partial<Pick<UserEntityRaw, 'user_name' | 'email_address'>>): Promise<UserEntityRaw | null>;
  delete(id: string): Promise<boolean>;
  disconnect(): Promise<void>;
}
```

## Project structure

```
fullstack-agnostic-data-ecosystem/
├── CONTEXT.md
├── docs/adr/
├── packages/
│   ├── core/                 # @fae/core
│   ├── adapter-mysql/        # @fae/adapter-mysql
│   ├── adapter-mongodb/      # @fae/adapter-mongodb
│   ├── adapter-postgres/     # @fae/adapter-postgres
│   ├── adapter-sqlite/       # @fae/adapter-sqlite
│   ├── svelte/               # @fae/svelte
│   ├── react/                # @fae/react
│   ├── vue/                  # @fae/vue
│   └── angular/              # @fae/angular
├── .env.example
├── package.json
└── README.md
```

## Roadmap

### First publishable milestone

- [x] `@fae/core` — Entity Service, types, transforms, User example, mock provider
- [x] `@fae/react` / `@fae/vue` / `@fae/angular` — semantic parity
- [x] `@fae/adapter-mysql`
- [x] `@fae/adapter-mongodb`
- [x] README aligned with domain model (`CONTEXT.md` / ADRs)

### After milestone 1

- [x] Portable Contract prototype for UserEntityRaw (JSON Schema)
- [x] Portable contracts for custom Entities and baseline comparison in CI
- [x] Run one selection scenario against the SDK and a separate vanilla HTTP client
- [ ] Official HTTP adapter (optional convenience)
- [ ] Example Node API showing Database Adapter + routes
- [ ] Backend runtime adapters for other languages (deferred)

## Development

```bash
npm run build
npm run typecheck
npm test
```

Tests use **Vitest**. Add files as `packages/<pkg>/src/**/*.test.ts` and run them with root `npm test`. Prefer the agreed seams (Entity Service, UserRepository) — see AGENTS.md.

CI runs type checks, builds, contract checks and tests on pushes and PRs to
`main`. The shared Entity Service scenarios run on React, Vue, Svelte and Angular 19,
then CI repeats the Angular checks on 17.3.12. Run the binding scenarios with
`npm test -- useFaeEntity use-fae-entity packages/svelte`.

## Contributing

Contributions welcome. Please open an issue before large changes so we can align on architecture. Prefer reading `CONTEXT.md` and `docs/adr/` first.

## License

MIT (coming soon)
