# Integration checks

Use Node 22.13 or later and start in the repository root.

```sh
npm ci
npm run build
npm run typecheck
npm run check:size
npm run contract:check
npm test
```

The size check bundles the generic service and User service separately with
esbuild. It flags any bundled Zod code or a compressed entry over 4 KiB.
This regression budget excludes application code and custom validators.

## Databases

SQLite uses the synchronous Node driver. It creates the User table in memory by
default. Supply a filename for local persistence. Keep blocking queries off
latency-sensitive servers. Node may print an experimental SQLite warning.

```ts
import { createSqliteAdapter } from '@fae/adapter-sqlite';
import { createUserEntityService } from '@fae/core';

const db = createSqliteAdapter();
try {
  await db.repository.create({ id: '1', user_name: 'Ada', email_address: 'ada@example.com' });
  const users = createUserEntityService({ provider: db.provider });
  console.log(await users.fetch('1'));
} finally {
  await db.disconnect();
}
```

For PostgreSQL, initialize an application database with
[users.sql](../packages/adapter-postgres/schema/users.sql). Substitute the following
adapter in the example. A configuration object creates a pool. Passing an
already connected `pg.Client` transfers ownership to the adapter, including shutdown.

```ts
import { createPostgresAdapter } from '@fae/adapter-postgres';
const db = createPostgresAdapter({ connectionString: process.env.DATABASE_URL });
```

Set `FAE_TEST_POSTGRES_URL` to a dedicated test database before `npm test` to
enable the PostgreSQL cases. Each session creates its own temporary table.
CI supplies PostgreSQL 17. Without this variable the PostgreSQL cases are
skipped. MySQL and MongoDB use test doubles in the default suite.

## Svelte 5

```svelte
<script>
  import { writable } from 'svelte/store';
  import { userStore } from '@fae/svelte';
  const id = writable('1');
  const state = userStore(id);
</script>

<button onclick={() => id.set('2')}>Next</button>
<output>{$state.data?.name ?? $state.status}</output>
```

Call `provideUserService(service)` in a parent component or pass a service as
the second argument of `userStore`. The fallback uses the built-in mock.
`entityStore(service, id)` accepts any Entity Service and a fixed id or readable
id store. The last subscriber leaving cancels the current selection.

## Browser checks

Build the root workspaces first. The fixture installs local package copies,
so rerun its clean install after changing the SDK. Use an installed Chrome
or set `FAE_BROWSER=msedge` for Edge.

```sh
cd examples/web
npm ci --ignore-scripts
npm run build
npm run verify
```

The fixture compiles a Svelte component, launches the Next.js Pages Router
and Nuxt production servers on loopback and checks SSR HTML, hydration,
selection changes, errors and reset. It uses mock User data. These checks
exercise the existing React and Vue bindings in specific apps. They do not
cover Next.js App Router or every rendering mode.

## Python providers and coding agents

Use Python 3.14 and run these commands from the repository root after building
the SDK. Activate the virtual environment using `.venv\Scripts\Activate.ps1`
in PowerShell or `source .venv/bin/activate` in a POSIX shell after the first line.

```sh
python -m venv .venv
python -m pip install -r python/requirements.txt
python python/verify.py
python python/verify_mcp.py
```

The [shared validator](../python/fae_contracts.py) checks User and Order
responses against reviewed JSON Schema files. The [demo APIs](../python/example_api.py)
mount FastAPI, Django and Flask on one temporary local server. The JS Entity
Service compares successful reads with SQLite and exercises subscription,
missing users, renamed fields and wrong types. The fixtures share synthetic
data and validation logic. They do not exercise Django ORM or migrate a database.

The [MCP guide](agents/contract-tools.md) shows how a coding agent can read
the two baselines, check a response and review a candidate schema over stdio.
