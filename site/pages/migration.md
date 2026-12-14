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
