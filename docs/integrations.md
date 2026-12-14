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
import { createSqliteAdapter } from '@faehq/adapter-sqlite';
import { createUserEntityService } from '@faehq/core';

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
import { createPostgresAdapter } from '@faehq/adapter-postgres';
const db = createPostgresAdapter({ connectionString: process.env.DATABASE_URL });
```

Set `FAE_TEST_POSTGRES_URL` to a dedicated test database before `npm test` to
enable the PostgreSQL cases. Each session creates its own temporary table.
CI supplies PostgreSQL 17. Without this variable the PostgreSQL cases are
skipped. MySQL and MongoDB use test doubles in the default suite.

## Orders

The Order service validates nested items and defaults `shipped` to false.
It derives `totalCents` on read. The v1 schema checks the number type.
The service additionally rejects fractional cents and unsafe integer totals.

```ts
import { createOrderAdapter } from '@faehq/order';
import { createSqliteDocumentStore } from '@faehq/adapter-sqlite';

const orders = createOrderAdapter(createSqliteDocumentStore());
try {
  await orders.repository.create({ id: 'A', items: [{ sku: 'tea', cents: 350 }] });
  console.log((await orders.service.fetch('A')).totalCents); // 350
} finally {
  await orders.disconnect();
}
```

Each document store scopes records by kind and id. Use
`createPostgresDocumentStore`, `createMysqlDocumentStore` or
`createMongodbDocumentStore` with the corresponding adapter configuration.
Initialize [PostgreSQL](../packages/adapter-postgres/schema/documents.sql)
or [MySQL](../packages/adapter-mysql/schema/documents.sql) before use.
Order replacement writes the full record. Provider reads distinguish
`ORDER_NOT_FOUND` from `ORDER_READ_FAILED` and preserve the failure cause.
Keep driver errors out of public responses.

To run all Order tests, configure `FAE_TEST_POSTGRES_URL`,
`FAE_TEST_MYSQL_URL` and `FAE_TEST_MONGO_URL` for dedicated test instances.
Install the MySQL document schema first. MongoDB tests create and drop
a temporary database. SQLite runs by default.

## Selection and performance

Use `createEntityController(withSharedRequests(service))` from `@faehq/core`
for an optional selection owner. Subscribe to receive the current snapshot,
call `select(id)` to replace a selection, `select(null)` to clear it and
`dispose()` when its owner closes. The service also accepts an
`onSubscriberError` callback for observer failures.

Reuse one shared service per authorization context. A pending read for one id
can serve multiple readers. Cancelling the last reader aborts the underlying
request. Completed results are discarded. Never share across tenants or SSR requests.

Run `npm run benchmark` after building or `node scripts/benchmark.mjs --json`
for automation. One warmup precedes nine measured rounds. Compare median
microseconds per operation on the same machine and Node version. SQLite uses
1,000 in-memory rows. The concurrent case counts provider calls for 20 readers.

## Svelte 5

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

## .NET 10

Use the .NET 10 SDK from the repository root. The executable embeds the
reviewed User and Order schemas at build time. Rebuild after schema changes.

```sh
dotnet restore dotnet/Fae.Contracts.csproj --locked-mode
dotnet build dotnet/Fae.Contracts.csproj -c Release --no-restore
echo '{"id":"A","items":[{"sku":"tea","cents":125}]}' | dotnet dotnet/bin/Release/net10.0/Fae.Contracts.dll order
```

Choose `user` or `order` and pipe one JSON value to stdin. Success writes
the entire validated payload to stdout, including extra fields. Avoid
logging sensitive responses. Exit 1 writes a JSON diagnostic to stderr
with the failing path, expected type, actual type and a provider hint.
Exit 2 indicates invalid JSON or usage. C# providers can call
`Contracts.Validate(name, jsonElement)` and check for a null result.

After building the TypeScript packages, set `FAE_TEST_DOTNET` to the absolute
path of `dotnet/bin/Release/net10.0/Fae.Contracts` (append `.exe` on Windows)
and run `npm test -- dotnet`. CI enables these Entity Service checks.
This example validates response shape. The Order service separately checks
integer cents and totals.

## ASP.NET Core and EF Core

Build the TypeScript packages and install the [Python dependencies](#python-providers-and-coding-agents)
first. From the repository root, use the .NET 10 SDK and the activated Python
environment. Append `.exe` to the last path on Windows.

```sh
dotnet restore dotnet/Api/Fae.Api.csproj --locked-mode
dotnet build dotnet/Api/Fae.Api.csproj -c Release --no-restore
python python/verify.py --dotnet dotnet/Api/bin/Release/net10.0/Fae.Api
```

The verifier starts two loopback servers on temporary ports. The same
TypeScript Entity Services check FastAPI, Django, Flask, ASP.NET Core Minimal
API and MVC controllers. Both C# handlers read the same EF Core rows via
`GET /{minimal|controllers}/{users|orders}/{id}`. The example covers User
subscriptions, optional extra fields, 404 responses, malformed stored data,
nested Order amounts and computed totals. Invalid responses include the
diagnostic code, path, expected type, actual type and repair hint.

SQLite is the default. To repeat the run against SQL Server, set
`FAE_TEST_SQLSERVER` to a connection string for a dedicated test instance
with permission to create and drop databases. For an installed Windows
LocalDB instance, use PowerShell from the same environment.

```powershell
$env:FAE_TEST_SQLSERVER = 'Server=(localdb)\MSSQLLocalDB;Integrated Security=true;TrustServerCertificate=true'
try {
  python python/verify.py --dotnet dotnet/Api/bin/Release/net10.0/Fae.Api.exe
} finally {
  Remove-Item Env:FAE_TEST_SQLSERVER
}
```

The fixture overrides the catalog with a fresh `fae_test_<guid>`, seeds
synthetic JSON documents and removes its database on normal shutdown.
The harness checks which provider actually started. It stops the C# server
by closing stdin. A forced termination can leave a temporary database.
These read-only endpoints exercise the provider boundary and include
intentionally invalid rows. Keep them local to integration tests.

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
