# Compare applications

## 1. Capture a draft

After [setup](./index.md), use the standalone HTTP client as the old implementation. Only run trusted adapters. Each process inherits your environment. Use synthetic data, since action inputs and selected values go into the file.

```sh
node packages/verify/fae.mjs baseline capture examples/behavior/switch-user.actions.json examples/external/adapter.mjs draft.json
```

Two fresh processes must agree. Give each adapter a fresh fixture and finish within 15 seconds. The action list selects scalar leaves by dotted paths, including data.id. To check arrays use a [handwritten spec](./spec.md).

## 2. Approve and compare

Inspect every expectation, fixture and revision. Save a copy as reviewed.json and change only the top-level status to reviewed after approving it. Keep the file under code review.

```sh
node packages/verify/fae.mjs baseline compare reviewed.json examples/external/adapter.mjs examples/behavior/fae.mjs
```

Check reference and candidate against the reviewed baseline, then inspect differences between them. Both clients can make the same mistake. This example checks identity and loading state, so a renamed email field is outside its coverage.

## 3. Plan a contract change

```mermaid
flowchart LR
  Schema --> Impact --> Replay
  Replay --> Review --> Rollout
  Review --> Rollback
```

```sh
npm run contract:export -- examples/order-breaking.mjs dist/breaking.json
node packages/verify/fae.mjs migrate plan contracts/order.v1.json dist/breaking.json examples/consumers.json
```

Expect exit 1. Changing cents to a string selects order-total through the explicit consumer manifest. Keep the original field during rollout, backfill values and replay old and new readers before retirement. Plans do not execute SQL or discover undeclared consumers.

## 4. Reduce a failure

Use the synthetic cart with a known unit regression. Run from the repository root and choose a new output filename.

```sh
node packages/verify/fae.mjs baseline minimize examples/minimize/reviewed.json examples/minimize/reference.mjs examples/minimize/candidate.mjs reduced.json
```

The five steps reduce to add and read (original steps 2 and 4). Run the returned replay arguments with fae, or replace fae with node packages/verify/fae.mjs. Expect exit 1 at `$[1].state.totalCents`, with 15 instead of 1500. Keep the original baseline and both adapters.

The reference must pass. Every subset runs twice in fresh processes. Reduction preserves the first failing candidate step, diagnostic code, path and displayed actual value. Success means no remaining single step can be removed under those conditions. A shorter sequence might exist. Budget defaults to 64 paired comparisons (2–1000). Instability, exhausted budget or incomplete replay requires review and produces no new file.

## 5. Find consumer reads

```sh
node packages/verify/fae.mjs discover examples/discovery/targets.json suggested.json
```

Run from a project with TypeScript installed. Each [target](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/examples/discovery/targets.json) names a file relative to that list, a local exported function, a consumer name and optional scenarios. Its first parameter represents the raw entity. The compiler uses strict NodeNext settings. It follows const aliases, destructuring, indexed reads and selected array callbacks within that function.

The report points to source locations. Review suggested.json before using it with migrate plan. Pass an existing manifest as the last argument to combine paths and scenarios by consumer name. Dynamic keys and unresolved reads exit 2 without writing suggestions. The scan cannot prove coverage of other functions or runtime behavior. Run the full suite.
