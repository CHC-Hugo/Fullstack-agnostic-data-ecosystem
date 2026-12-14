# Concepts and architecture

## System boundary

```mermaid
flowchart LR
  UI --> Adapter --> Service[Entity Service]
  Service --> Provider --> API --> Storage
  Repository --> Storage
```

A frontend adapter maps a selection into framework state. An Entity Service validates raw input and maps it into an application value. A provider reads by ID. A repository owns persistence operations. A local database adapter can implement both roles without an HTTP layer.

## Module dependencies

```mermaid
flowchart TD
  UI[React / Vue / Angular / Svelte] --> Core
  Entity --> Core
  Entity --> Zod
  HTTP --> Core
  DB[Database adapters] --> Core
  CLI --> Verify --> Zod
```

The generic service accepts a parser through a structural interface. Keep validation libraries at the model boundary. The verification CLI accepts JSON from an independent application.

## Life of a read

```mermaid
sequenceDiagram
  participant App
  participant Service
  participant Provider
  App->>Service: fetch(id)
  Service->>Provider: fetchRaw(id)
  Provider-->>Service: raw
  Service->>Service: validate and map
  Service-->>App: entity or error
```

A portable contract describes provider input. Derived values such as totalCents need a separate behavior check. See the [architecture decisions](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/tree/main/docs/adr).
