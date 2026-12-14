# FAE

Framework-Agnostic Equivalence — behavior verification for migrations and rewrites, with a TypeScript SDK as the reference path. See [ADR 17](docs/adr/0017-migration-verification-first.md) for why the product moved from SDK-first.

## Language

**FAE**:
A toolkit that checks whether a rewritten or migrated application still honors its data contracts and still produces the same observable state transitions as before. The application under test does not need to adopt the SDK. Not an application that runs business workflows, and not an end-to-end UI testing framework.
_Avoid_: Fullstack-Agnostic Data Ecosystem (the former name), data access SDK, data layer (as the product name), demo app, platform, test framework

### Verification

**Scenario**:
A reviewed, versioned list of steps; each names an Action, optional input and the fields of the expected observable state. Follows the behavior schema and is the unit a verdict is reported against.
_Avoid_: Test case, script, spec (alone)

**Action**:
One named operation a Test Adapter performs on the application under test, such as `select`.
_Avoid_: Command, event, step (a step pairs an Action with an expectation)

**Observation**:
The observable state recorded after one Action — only the fields a Scenario or allowlist selects, never the application's internals.
_Avoid_: Snapshot, log entry

**Trace**:
The ordered list of Observations from one run of a Scenario's Actions.
_Avoid_: Recording, log, history

**Baseline**:
The behavior a Candidate is compared against. A captured Baseline starts as a **draft** and is reused only after a person marks it **reviewed**. A reviewed Baseline is never replaced by tooling.
_Avoid_: Golden file, snapshot, expected output

**Candidate**:
The new or changed implementation whose Traces are checked against a Baseline — typically the rewritten stack in a migration.
_Avoid_: Target, new version (when ambiguous)

**Paired Comparison**:
Driving the Baseline and Candidate applications as fresh, isolated processes with identical Actions and fixtures. Reports run-to-run differences separately from violations of the reviewed Scenario; two identically wrong runs still fail.
_Avoid_: Diff test, A/B test

**Verdict**:
The outcome of a check, carried by the exit code: pass (0), drift (1), or needs review (2). Missing Observations, crashed adapters, unapproved drafts and unsupported schema keywords are needs-review, never pass.
_Avoid_: Score, warning

**Reason**:
The stable, machine-readable cause attached to each drift diagnostic, such as `missing-field` or `unexpected-data`, with a `suggestion.kind` for the fix. Automation matches on the Reason, never on message text.
_Avoid_: Error message, category

**Suite**:
A manifest of recorded Scenario checks, each with an `id`, Scenario, Trace and optional Baseline, verified together with one combined Verdict. A passing case may be reused from a trusted cache only while its files and the verifier version are unchanged.
_Avoid_: Test suite (the Vitest tests), batch

**Test Adapter**:
A trusted local module that performs Actions against the application under test and returns Observations (`perform`, optional `dispose`). It belongs to the consumer's test code, not to the SDK.
_Avoid_: Adapter (alone, which means an SDK Adapter), driver, plugin

**Contract Check**:
Comparing a candidate JSON Schema with a reviewed snapshot for changes that would break old and new readers coexisting during rollout. Covers declared shapes only; a passing check does not prove semantic equivalence such as cents versus dollars.
_Avoid_: Schema validation (that checks one payload, not two versions)

**Consumer Manifest**:
The declared map from consuming components to the contract paths they read and the Scenarios that cover them. Drives which replays a migration plan selects. Its coverage is only what is declared.
_Avoid_: Dependency graph (until dependencies are discovered from code)

**Repair Mapping**:
A field move, limited to a Scenario's declared aliases, that the runner proposes only when the projected Trace passes. A proposal, never an applied fix; acceptance requires a run without the mapping.
_Avoid_: Auto-fix, patch

**Portable Contract**:
A language-neutral schema of an FAE entity that non-TypeScript stacks can implement against without consuming the TypeScript SDK. The post-milestone prototype exports Raw Entity inputs as JSON Schema 2020-12 from the built-in User definition or compatible custom schemas and checks selected contracts against versioned baselines.
_Avoid_: Cross-language runtime, native binding, polyglot SDK

### Reference SDK

The TypeScript packages that implement the behaviors the shared Scenarios encode and the easiest way for a TypeScript application to produce Traces. Supported, but not the product's headline.

**Adapter**:
A package that bridges FAE core contracts to one concrete stack — typically a frontend framework or a database. New Adapters are added only when they help record or replay behavior.
_Avoid_: Connector, plugin, driver (as the public product name); Test Adapter (that runs Actions in verification)

**Frontend Adapter**:
An Adapter that bridges Entity Service Subscribe into one UI framework's primitives. Parity means the same semantics (inject service, generic entity bridge, User example, AsyncState) — not identical export names.
_Avoid_: Framework SDK, UI kit

**Service Provider** (UI):
The framework entry that injects the default User-oriented service into the component tree. Custom Entities are passed explicitly into the generic entity bridge — not registered in a multi-entity registry for the first milestone.
_Avoid_: Entity registry, service locator, global store

**Core Data Service**:
A User-oriented compatibility facade over Entity Service. Kept for existing call sites; not the primary public concept in docs going forward.
_Avoid_: treating it as the core product API name

**Mock Provider**:
The built-in in-memory Data Provider used when none is injected, so frontend adapters can run without a database. Documented as simulation, not production persistence.
_Avoid_: real backend, default database

**Entity**:
The consumer-facing domain model for one resource type, expressed in the core contract shape (typically camelCase).
_Avoid_: DTO, model, resource, record

**Raw Entity**:
The persistence or transport shape of an Entity before core transformation (often snake_case). The shared boundary between Database Adapters and Entity Service — never skipped per database.
_Avoid_: Backend DTO, row, document (as the public product name)

**Database Adapter**:
An Adapter that persists and loads Raw Entities for a concrete database. Exposes both a Repository (writes/queries) and a Data Provider (Entity Service reads). The first publishable milestone requires both MySQL and MongoDB. In that milestone, backend integration means using these adapters inside the consumer's own API — not a separate backend-adapter package.
_Avoid_: ORM wrapper, driver package (as the product name), Backend Adapter (as a required first-milestone package)

**Entity Service**:
The framework-agnostic core API for one Entity type — read and one-shot subscribe by id only; the primary unit consumers and frontend adapters bind to. Lists and filtered queries are not part of this API.
_Avoid_: CoreDataService (legacy User facade), data client, store, CRUD service, live query layer, list service

**Subscribe**:
A one-shot async load bridged through callbacks (`loading` → `success` | `error`), used to connect Entity Service to UI primitives. Not a continuous feed of updates.
_Avoid_: Live query, observable stream, cache subscription, realtime sync

**Repository**:
The persistence-facing API for an Entity's Raw Entity, including writes and queries beyond single-id fetch.
_Avoid_: Entity Service, data provider (as the write surface)

**Data Provider**:
The injectable read source an Entity Service uses to load one Raw Entity by id.
_Avoid_: Repository, client, fetcher

**User**:
The first official example Entity shipped with FAE; not the only Entity the SDK is designed around. Remains bundled with core primitives until a second first-party Entity forces a package split.
_Avoid_: Account, profile (unless defined as separate Entities later)
