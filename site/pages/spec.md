# Behavior specification v1

This draft documents the current runner. Use the [JSON Schema](/behavior.schema.json) for syntax and check the following semantics in a runner.

```json
{
  "version": 1,
  "scenario": "select",
  "steps": [
    {"action":"select","input":"B","expect":{"status":"loading","data":null}}
  ]
}
```

The trace contains one observation per step, in order. The adapter receives the action and optional input. The runner compares the action and the observed state.

```json
[{"action":"select","state":{"status":"loading","data":null,"error":null}}]
```

Each expectation must be a nonempty object. Extra state keys are allowed by default. Missing differs from null. Arrays require equal length and order. A passing baseline switches to exact state comparison. Unsupported versions require review. A path uses zero-based indexes while the step label starts at 1.

Optional aliases declare allowed field moves with parent, from and to. Apply a proposed mapping in the application, then verify a fresh trace without a mapping. [Reference fixtures](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/tree/main/examples/behavior).
