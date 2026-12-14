# HTTP reads and a local SQLite API

From the workspace root, run `npm ci`, `npm run build`, then
`node scripts/check-http.mjs`. This starts a fresh loopback API per scenario,
uses real HTTP for each step, checks the expected observations and verifies
that a changed observation would fail. It closes each server and releases
its in-memory databases. Node.js 22.13 or newer is required for the example.

## Read through a service

The [HTTP package](../packages/http/src/index.ts) implements a Data Provider.
The Entity Service remains responsible for contracts, mapping and subscriptions.
Use native Fetch, `AbortSignal.any` and `AbortSignal.timeout` in the runtime.

```ts
import { createUserEntityService } from '@faehq/core';
import { createHttpUserProvider } from '@faehq/http';

const users = createUserEntityService({
  provider: createHttpUserProvider({
    collection: '/users',
    headers: { 'x-demo-actor': 'editor' },
    timeoutMs: 5000,
  }),
});
const user = await users.fetch('a');
```

Use an absolute collection URL on the server. A browser may use a relative
path on its own origin. The adapter adds one encoded id segment and disallows
empty or dot segments. The collection must have no query or fragment. Pass
`headers`, `credentials` or a custom `fetch` if needed. Scope each provider to
a single authorization context. A custom transport should honor the signal.
The default 15-second deadline covers the response body. Redirects are rejected.

For a custom declaration, replace the User convenience wrapper with the
generic provider. For example, given the [Member model](../examples/member.mjs)
and an API returning its raw data, use the following in a browser module.

```js
import { createHttpProvider } from '@faehq/http';
import { Member } from './examples/member.mjs';

const members = Member.service(createHttpProvider({ collection: '/members' }));
const profile = await members.fetch('a');
```

The local fixture below serves `/users`, not `/members`. For relationships,
pass a scoped batch loader as the second argument of `service` as shown in
the [declaration guide](entity-declarations.md).

| Result | Service error |
| --- | --- |
| Caller aborts | `ABORTED` |
| Deadline expires | `HTTP_TIMEOUT` |
| Transport or response stream fails | `HTTP_NETWORK` |
| Successful response contains invalid JSON | `HTTP_INVALID_JSON` |
| Valid JSON violates the User contract | `INVALID_USER_RAW` with field path |
| HTTP failure | API error code or `HTTP_<status>`, plus numeric `status` |

A JSON error can supply `diagnostic.path`, `expected`, `actual` and `help`.
The endpoint code stays in `code` and `diagnostic.code` becomes `diagnosticCode`.
The provider copies these string fields onto the error, capped at 512
characters each. Keep diagnostics free of personal data and secrets.
It never forwards arbitrary server messages as display text.

## Run the example API

Run `node examples/node-api/server.mjs`. Copy its printed URL into the
following Node.js module and run it from the repository root. The server
starts empty. Use Ctrl+C to stop it.

```js
import { createUserEntityService } from '@faehq/core';
import { createHttpUserProvider } from '@faehq/http';

const origin = 'http://127.0.0.1:REPLACE_PORT';
const collection = origin + '/users';
const headers = { 'x-demo-actor': 'editor', 'content-type': 'application/json' };
const response = await fetch(collection, {
  method: 'POST', headers,
  body: JSON.stringify({ id: 'a', user_name: 'Ada', email_address: 'ada@example.com' }),
});
if (!response.ok) throw new Error('Create failed: HTTP ' + response.status);
const users = createUserEntityService({ provider: createHttpUserProvider({ collection, headers }) });
console.log(await users.fetch('a')); // { id: 'a', name: 'Ada', email: 'ada@example.com' }
```

The [Node server](../examples/node-api/app.mjs) uses the SQLite adapter for
User CRUD. It sorts and pages the small fixture in memory. Send JSON to
`POST /users` and `PATCH /users/:id`, or use `GET` and `DELETE` on the same id.
User IDs allow letters, digits, underscores and hyphens. Use
`GET /users?prefix=A&sort=name&offset=0&limit=20` to filter before paging.
The [transaction example](../examples/node-api/ledger.mjs) uses a separate
SQLite connection per tenant to demonstrate rollback and exact integer cents.

**Local demo only.** `x-demo-actor` selects a synthetic principal. Anyone
able to call the fixture can choose `editor`, `viewer` or `other`. The first
two share records, the viewer is read-only, and the third uses independent
databases. A deployed API needs authenticated principals and server-side
authorization. Never trust a client header to authenticate a caller.

## Replay portable scenarios

```sh
node packages/verify/cli.mjs --spec contracts/behavior/user-crud.json --adapter examples/node-api/adapter.mjs --json
```

Each `request` step takes a same-origin path, optional HTTP method, body and
actor, and observes HTTP status and JSON data. A `select` step reads by id
through the User Entity Service and observes its mapped data or error code.
The [adapter](../examples/node-api/client.mjs) defaults to the editor actor.
Other stacks can implement these actions or export the equivalent JSON
trace for [offline verification](behavior-verification.md). Use isolated
fixtures since these scenarios intentionally perform writes.

| Scenario | Observable outcome |
| --- | --- |
| [CRUD](../contracts/behavior/user-crud.json) | Duplicate and invalid writes fail, existing data survives, a deleted row cannot be selected |
| [Pages](../contracts/behavior/user-pages.json) | Filtering, ascending or descending name order, stable id tie-breaks, offsets and invalid query handling |
| [Isolation](../contracts/behavior/user-isolation.json) | Unauthorized actors, read-only writes and access to another tenant's records are rejected |
| [Rollback](../contracts/behavior/transfer-rollback.json) | A missing destination after a debit leaves balances and timestamps unchanged |
| [Amounts and time](../contracts/behavior/amount-time.json) | Reject fractional or unsafe cents and timestamps without offsets, normalize valid values to UTC |

## Compare Python and ASP.NET Core

After following the [integration setup](integrations.md#aspnet-core-and-ef-core),
run `python python/verify.py --dotnet dotnet/Api/bin/Release/net10.0/Fae.Api`
(append `.exe` on Windows). Omitting `--dotnet` and its path runs just the
Python providers. The [provider parity scenario](../contracts/behavior/provider-parity.json)
uses the same nine observations for FastAPI, Django, Flask, Minimal API and
controllers. Each entry goes through the HTTP provider and Entity Service.
The runner compares complete projected states including subscription events,
Order totals, missing records and invalid nested fields. It also compares
successful User reads with a separate SQLite reference. This read-only
scenario has different fixtures from the five Node API write scenarios.
