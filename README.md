# FAE — Framework-Agnostic Equivalence

**English** · [繁體中文](./README.zh-TW.md) · [Documentation](https://chc-hugo.github.io/Fullstack-agnostic-data-ecosystem/)

**Check that a rewrite or migration preserves API contracts and application behavior.**

Coding agents have made rewriting a frontend, backend or data layer cheap. Showing that the new version still behaves like the old one has not become cheaper. After a framework migration, an API can still return valid JSON while the UI briefly shows the previous user's data. FAE checks both the response shape and the sequence of states a user sees, and reports each difference with the failing step, field path and repair hint. Run the checks in CI or hand the report to a coding agent. The application under test does not need to adopt FAE.

![CI](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/actions/workflows/ci.yml/badge.svg)

[What FAE checks](#what-fae-checks) · [Quick start](#quick-start) · [Compare two implementations](#compare-two-implementations) · [Contract changes](#try-a-contract-change) · [Reference SDK](#reference-sdk)

## What FAE checks

Use FAE when you, or a coding agent, rewrite part of a system and need to know
that nothing users rely on has changed.

| Question | Command | What you get |
| --- | --- | --- |
| Does the new version show the same states in the same order? | `fae-verify` | The step, field path and a fix hint, such as "step 3 still shows the previous user's data" |
| Do the old and new applications behave the same for the same actions? | `fae baseline capture`, `fae baseline compare` | Differences from the reviewed baseline and between the two runs |
| Will this API schema change break a consumer? | `fae migrate plan` | Breaking fields, affected consumers and the scenarios to replay |
| Which code reads this field? | `fae discover` | Source locations, as suggestions to review |
| Which steps actually cause the failure? | `fae baseline minimize` | The shortest replay that still fails |
| Can a renamed field be mapped back? | `fae-verify --repair` | A field mapping, proposed only after it makes the trace pass |
| How do I check a large trace or many scenarios? | `--stream`, `fae verify suite` | Batched reading, paged reports and reuse of unchanged passing cases |

Every check ends with an exit code: 0 passed, 1 behavior or a contract
changed, 2 a person needs to review. Run it in CI or give the JSON report to
a coding agent.

```text
old app ── record actions and states ──▶ draft baseline ── a person reviews ──▶ reviewed baseline
                                                                                       │
new app ── replay the same actions ───────────────────────────────────────────────────▶ compare ──▶ pass, or the step and field that differ
```

FAE is not an application framework and does not replace unit tests. It
checks only what a scenario names or a baseline records, so it cannot tell
that cents became dollars when both are numbers. The application under test
does not install FAE: any stack that can write JSON works.

This repository started as a TypeScript data SDK. That code remains as the
[reference SDK](#reference-sdk), used as an example and a test subject.
Only [`@faehq/verify`](https://www.npmjs.com/package/@faehq/verify) is published.

## Quick start

Use Node.js 22.13 or newer. Open a terminal in an empty folder. These commands download a [scenario](contracts/behavior/switch-user.json) and two recorded traces, then check each trace with [`@faehq/verify`](https://www.npmjs.com/package/@faehq/verify) from npm. No clone, database, environment file, API keys or application SDK is needed.

~~~sh
curl -fsSL -O https://raw.githubusercontent.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/main/contracts/behavior/switch-user.json -O https://raw.githubusercontent.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/main/examples/behavior/reference.json -O https://raw.githubusercontent.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/main/examples/behavior/stale.json
npx -p @faehq/verify fae-verify --spec switch-user.json --trace reference.json
npx -p @faehq/verify fae-verify --spec switch-user.json --trace stale.json
~~~

The first trace passes. The second exits with code 1 because selecting B leaves A's data visible while B loads. The fix is to clear the previous result when loading B starts.

~~~text
error[FAE202]: Behavior differs from switch-user
  --> stale.json:4:50
   = step 3: select
   |
   | $[2].state.data
   |            ^^^^
   = expected: null
   = actual: object
   = help: Clear the previous result before exposing a new selection.
~~~

Append `--json` for a machine-readable report. The verifier checks the steps and fields you specify. Add a passing reference trace with `--baseline` to compare every recorded state field.

The sections below use files in this repository. Clone it, then run `npm ci` and `npm run build` in its root directory.

## Compare two implementations

Start from an existing test instead of writing expectations first. After
`npm run build`, capture a draft baseline from the [external HTTP client](examples/external/app.mjs)
with this [action list](examples/behavior/switch-user.actions.json).

```sh
node packages/verify/fae.mjs baseline capture examples/behavior/switch-user.actions.json examples/external/adapter.mjs draft.json
```

Review the expected values. Save a copy as `reviewed.json` and change its
top-level `status` from `draft` to `reviewed` only if the behavior is correct.
Compare both clients with that same file. One is the standalone HTTP client,
the other is built on the reference SDK.

```sh
node packages/verify/fae.mjs baseline compare reviewed.json examples/external/adapter.mjs examples/behavior/fae.mjs
```

Exit 0 requires both runs to match the reviewed scenario and each other. Exit 1
means drift. Exit 2 needs review, for example after a missing observation or a
crashed adapter. Use trusted adapters and synthetic inputs. The example checks
status, user IDs and when data clears. Email addresses are outside its
[selected fields](docs/behavior-verification.md#capture-and-compare).

Run `npm run build` followed by `npm run verify:behavior` to exercise the SDK and a separate vanilla HTTP client. The example verifies a proposed field mapping, then starts a fresh client to check the actual fix against the original scenario.

## Try a contract change

Run from the repository root after `npm ci`. The first command builds core,
exports User and Order, and compares them with the tracked v1 files in
[`contracts/`](./contracts/). The last command intentionally exits 1.

```bash
npm run contract:check
npm run contract:export -- examples/order-breaking.mjs dist/breaking.json
npm run contract:diff -- contracts/order.v1.json dist/breaking.json
# error[FAE101] at $.items[].cents, expected number, actual string
```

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
flags optional removals and changed unions, patterns, formats and defaults.
String enum order is ignored. Cyclic and external references, empty enums,
impossible numeric ranges and the reserved key `__proto__`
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
`@faehq/core/user-raw.schema.json`). Other stacks can validate captured responses
against this file. The check covers supplied samples only.

## Choose a workflow

| Goal | Start here |
| --- | --- |
| Check an existing app without adopting the SDK | [Record a trace or run a trusted adapter](docs/behavior-verification.md) |
| Plan and verify a rollout | [Migration plans, generated models and evidence](docs/toolchain.md) |
| Catch a renamed field or a changed type before deployment | [Compare versioned JSON Schemas](#try-a-contract-change) |
| Verify an AI-assisted change | [Inspect MCP diagnostics and replay approved field mappings](docs/agents/contract-tools.md) |
| Check Spring Boot or Blazor | [Replay shared scenarios](docs/extra-stacks.md) |
| Add fields or relationships to an SDK model | [Declare a model and load friends on demand](docs/entity-declarations.md) |
| Read nested friends or change links | [Pagination and SQLite join tables](docs/relations.md) |
| Share data access and selection logic | [Use the reference SDK](#reference-sdk) with React, Vue, Angular or Svelte |

## Packages

npm packages use the `@faehq` scope because `@fae` belongs to another publisher. The CLI commands `fae` and `fae-verify`, PyPI `fae-contracts` and NuGet `FAE.Contracts` keep their names ([ADR 18](docs/adr/0018-rename-to-faehq-scope.md)).

| Package | Role | Status | Description |
| --- | --- | --- | --- |
| `@faehq/verify` | Verification | Local workspace | [Standalone behavior checks](docs/behavior-verification.md), baseline capture, paired comparison, [migration plans and model generation](docs/toolchain.md) |
| Portable contracts | Verification | Prototype | JSON Schema export and compatibility checks for User and custom Entities |
| [Python MCP server](docs/agents/contract-tools.md) | Verification | Local example | Contract, diagnostic, behavior and repair tools for coding agents |
| [.NET 10 validator](docs/integrations.md#net-10) | Verification | Local example | Check User and Order JSON against embedded v1 contracts from C# or stdin |
| [ASP.NET Core and EF Core](docs/integrations.md#aspnet-core-and-ef-core) | Verification | Integration example | Compare Minimal API and controller reads on SQLite or SQL Server with three Python providers |
| `@faehq/core` | Reference SDK | ✅ Available | Entity Service, types, transforms, User example, `CoreDataService` facade |
| `@faehq/entity` | Reference SDK | Local workspace | Typed field declarations, projections, relationship loading and JSON Schema export |
| `@faehq/order` | Reference SDK | Local workspace | [Order service and storage](docs/integrations.md#orders) on all four database adapters |
| `@faehq/http` | Reference SDK | Local workspace | [HTTP Data Provider and Node SQLite API](docs/http.md) |
| `@faehq/adapter-mysql` | Reference SDK | ✅ Available | MySQL `UserRepository` + `UserDataProvider` |
| `@faehq/adapter-mongodb` | Reference SDK | ✅ Available | MongoDB `UserRepository` + `UserDataProvider` |
| `@faehq/adapter-postgres` | Reference SDK | Local workspace | PostgreSQL pool or connected client |
| `@faehq/adapter-sqlite` | Reference SDK | Local workspace | Built-in Node SQLite, file or memory |
| `@faehq/react` | Reference SDK | ✅ Available | `useFaeEntity`, `useUser`, `FaeProvider` |
| `@faehq/vue` | Reference SDK | ✅ Available | `useFaeEntity`, `useUser`, `FaeProvider` / plugin |
| `@faehq/angular` | Reference SDK | ✅ Available | `useFaeEntity`, `useUser`, `provideFae` |
| `@faehq/svelte` | Reference SDK | Local workspace | Svelte 5 stores and User context |
| Backend runtime adapters | — | ⏳ Deferred | Node / Java / Python / .NET official packages |

## Reference SDK

The TypeScript SDK is optional for verification. It implements the behaviors the
shared scenarios encode, such as clearing a stale selection, aborting superseded
loads and validating raw input, and it is the easiest way for a TypeScript
application to produce traces. [ADR 17](docs/adr/0017-migration-verification-first.md)
explains why FAE moved from SDK-first to verification-first.

### SDK quick start

Use Node.js 22.13 or newer and npm. The example uses in-memory SQLite and
needs no database server, environment file or API keys.

```sh
npm ci
npm run build
node examples/friends.mjs
```

You should see two reads of Ada. The first has no `friends` key. The second
includes Bo exactly once, even though Bo also lists Ada as a friend.

### Add friends to a model

The [Member declaration](examples/member.mjs) maps the provider's
`display_name` to `name`. Extend it when the app needs a social profile.

```js
import { defineEntity, field } from '@faehq/entity';

const Member = defineEntity('Member', {
  id: field.string(),
  name: field.string().from('display_name'),
  email: field.email(),
  phone: field.string().optional(),
});

const SocialMember = Member.extend({
  friends: field.many().from('friend_ids'),
});
```

The [runnable example](examples/friends.mjs) stores IDs in `friend_ids`.
Only the second call loads related rows. Both calls use the same service.

```js
const plain = await service.fetch('a');
const social = await service.fetch('a', { include: ['friends'] });
console.log(plain.name, social.friends[0].name); // Ada Bo
```

**Try it yourself.** Add `phone: '123'` to Ada's row in
[`examples/friends.mjs`](examples/friends.mjs) and rerun `node examples/friends.mjs`.
Both results now include the phone number. The [declaration guide](docs/entity-declarations.md)
covers typed subscriptions, custom providers and storage.

Export the raw input schema for [Python or .NET](docs/entity-declarations.md#share-the-raw-contract).

```sh
npm run contract:export -- examples/member.mjs dist/member.json
```

### SDK architecture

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

    subgraph core ["@faehq/core"]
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

Use database adapters inside your own API. The [Python examples](docs/integrations.md#python-providers-and-coding-agents) validate FastAPI, Django and Flask responses against shared schemas. See the [domain vocabulary](CONTEXT.md) and [architecture decisions](docs/adr/) for design details.

### Define a custom Raw Entity

Use a Zod 4.6 schema to infer the mapping input and validate provider responses.
Zod is a development dependency here. Consumers bring their own parser with
`safeParseAsync` and, for export, an instance method `toJSONSchema`.
With a contract, `fetch` rejects invalid input with `INVALID_RAW_ENTITY` and
`subscribe` emits an error. The mapper receives the parsed result.

```ts
import { createEntityService, toRawSchema } from '@faehq/core';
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

### Usage

The snippets below show integration points. Supply your own `myApi`,
`myProvider` and application components where referenced. See the
[integration guide](docs/integrations.md) for database setup, browser tests,
Python, .NET and MCP. Keep database credentials on the server.

#### Entity Service (preferred)

Generic read + one-shot subscribe by id — the primary core API:

```typescript
import { createEntityService, createUserEntityService } from '@faehq/core';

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

#### Selection and cancellation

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

#### CoreDataService (compatibility facade)

Thin User-oriented wrapper kept for existing call sites. Prefer Entity Service for new code:

```typescript
import { CoreDataService } from '@faehq/core';

const service = new CoreDataService();
const user = await service.fetchUser('1');
// same as service.user.fetch('1')
```

#### Default mock provider

If you omit a Data Provider, core uses an in-memory **mock** User provider (Alice / Bob) so frontend adapters work zero-config. This is simulation — not production persistence.

#### React adapter

```tsx
import { CoreDataService } from '@faehq/core';
import { FaeProvider, useUser, useFaeEntity } from '@faehq/react';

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

#### Vue adapter

```ts
import { createApp } from 'vue';
import { createFaePlugin, useUser } from '@faehq/vue';

const app = createApp(App);
app.use(createFaePlugin());
app.mount('#app');

// in a component setup():
const state = useUser('1');
```

Same semantics as React: `useFaeEntity`, `useUser`, provider/plugin. Names follow Vue conventions.

#### Angular adapter

```ts
import { bootstrapApplication } from '@angular/platform-browser';
import { provideFae, useUser } from '@faehq/angular';

bootstrapApplication(AppComponent, {
  providers: [provideFae()],
});

// in an injection context:
const state = useUser('1');
```

Same semantics: `useFaeEntity`, `useUser`, `provideFae` / `useFaeService`.

#### Svelte 5 adapter

```svelte
<script>
  import { writable } from 'svelte/store';
  import { userStore } from '@faehq/svelte';
  const id = writable('1');
  const state = userStore(id);
</script>

<button onclick={() => id.set('2')}>Next</button>
<output>{$state.data?.name ?? $state.status}</output>
```

Use `entityStore(service, id)` for custom models.

#### MySQL adapter

Initialize schema (`packages/adapter-mysql/schema/mysql.sql`), then:

```typescript
import { CoreDataService } from '@faehq/core';
import { createMysqlAdapter, mysqlConfigFromEnv } from '@faehq/adapter-mysql';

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

#### MongoDB adapter

Documents store **Raw Entity** field names (`user_name`, `email_address`) so the boundary matches MySQL:

```typescript
import { createUserEntityService } from '@faehq/core';
import { createMongodbAdapter, mongodbConfigFromEnv } from '@faehq/adapter-mongodb';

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

#### Custom HTTP Data Provider

Use [`@faehq/http`](docs/http.md) for standard reads. For a custom transport, implement the provider interface.

```typescript
import { createUserEntityService, type UserDataProvider } from '@faehq/core';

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

### Core concepts

#### Entity (camelCase — consumer contract)

```typescript
interface UserEntity {
  id: string;
  name: string;
  email: string;
}
```

#### Raw Entity (snake_case — DB / transport contract)

```typescript
interface UserEntityRaw {
  id: string;
  user_name: string;
  email_address: string;
}
```

Core maps Raw Entity → Entity via `toUserEntity()` (or your `toEntity` for custom Entities).

#### AsyncState\<T\>

Unified async state for all frontend adapters:

```typescript
type AsyncStatus = 'idle' | 'loading' | 'success' | 'error';

interface AsyncState<T> {
  status: AsyncStatus;
  data: T | null;
  error: CoreDataError | null;
}
```

#### UserRepository (Database Adapters)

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
├── contracts/
├── dotnet/
├── examples/
├── python/
├── packages/
│   ├── verify/               # @faehq/verify
│   ├── core/                 # @faehq/core
│   ├── entity/               # @faehq/entity
│   ├── order/                # @faehq/order
│   ├── http/                 # @faehq/http
│   ├── adapter-mysql/        # @faehq/adapter-mysql
│   ├── adapter-mongodb/      # @faehq/adapter-mongodb
│   ├── adapter-postgres/     # @faehq/adapter-postgres
│   ├── adapter-sqlite/       # @faehq/adapter-sqlite
│   ├── svelte/               # @faehq/svelte
│   ├── react/                # @faehq/react
│   ├── vue/                  # @faehq/vue
│   └── angular/              # @faehq/angular
├── .env.example
├── package.json
├── README.md
└── README.zh-TW.md
```

## Roadmap

The [migration roadmap](docs/verification-roadmap.md) tracks seven deliverables
and their acceptance criteria.

- [x] Capture a draft baseline from an existing test
- [x] Run a paired comparison
- [x] Minimize a failing replay
- [x] Discover field dependencies
- [x] Publish a portable behavior specification draft
- [x] Reproduce a real open-source migration
- [x] Build a compatibility dataset

### First publishable milestone (reference SDK)

- [x] `@faehq/core` — Entity Service, types, transforms, User example, mock provider
- [x] `@faehq/react` / `@faehq/vue` / `@faehq/angular` — semantic parity
- [x] `@faehq/adapter-mysql`
- [x] `@faehq/adapter-mongodb`
- [x] README aligned with domain model (`CONTEXT.md` / ADRs)

### After milestone 1

- [x] Portable Contract prototype for UserEntityRaw (JSON Schema)
- [x] Portable contracts for custom Entities and baseline comparison in CI
- [x] Run one selection scenario against the SDK and a separate vanilla HTTP client
- [x] HTTP adapter and Node SQLite API with [five live scenarios](docs/http.md)
- [x] [Local release candidates and performance budgets](docs/toolchain.md)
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

Released under the [MIT License](./LICENSE). You may use, modify, and distribute FAE commercially or privately. Include the copyright and permission notices with copies or substantial portions of the software.
