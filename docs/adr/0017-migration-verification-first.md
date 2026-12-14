---
status: accepted
---

# Verify migrations first; the SDK becomes a reference path

FAE began as a TypeScript SDK that shares data contracts across stacks
([ADR 1](0001-typescript-sdk-first.md), [ADR 2](0002-entity-as-core-abstraction.md)).
Coding agents have since made rewriting a frontend, backend or data layer cheap.
The scarce step is no longer producing the new stack but showing that it still
behaves like the old one. FAE's primary product is therefore behavior verification
for migrations and rewrites: compare the contracts and observable state transitions
of a Baseline and a Candidate, and report each difference with a step, field path
and suggested fix that people and coding agents can act on. The application under
test does not need to adopt the SDK.

The SDK stays as the reference path. Entity Service and its adapters remain
supported, implement the behaviors the shared scenarios encode (clearing stale
selections, aborting superseded loads, validating Raw Entity input) and are the
cheapest way for a TypeScript application to produce Traces. They no longer lead
the product narrative.

**Considered options**: (1) keep the SDK as the product and add verification as a
feature; (2) lead with verification and keep the SDK as a reference path; (3) drop
the SDK. Chose (2). Option 1 asks teams to adopt a data layer before they see any
value, in a space already served by mature libraries. Option 3 discards the reference
implementation the scenarios were derived from and the easiest Trace source.

## Consequences

- Supersedes in part ADR 1 (product framing; the portable-contract stance for
  non-TypeScript stacks still holds), [ADR 2](0002-entity-as-core-abstraction.md)
  and [ADR 11](0011-core-data-service-is-facade.md) (the narrative leads with
  verification; Entity remains the SDK's core abstraction), and
  [ADR 15](0015-portable-contracts-after-milestone-1.md) (priorities now follow
  the [verification roadmap](../verification-roadmap.md)).
- `@fae/verify` (CLI and MCP) is released on its own schedule and does not wait
  for the SDK packages.
- No new database or framework adapters until the real-project pilot (roadmap
  item 6) is published. A new adapter must help record or replay behavior.
- The roadmap's release decision is the test of this pivot: if a pilot shows FAE
  adds no coverage or investigation time over the project's existing tests,
  record the gap before expanding further.
