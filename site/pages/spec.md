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

## Interpret a diagnostic

Use `--json` to read `code`, `path` and `step` when available. Optional `reason` and `suggestion.kind` guide follow-up checks. For example, `signed-zero` with `check-number-normalization` means to inspect rounding and serialization at that field. Re-run the comparison after a change.

Both file readers reject duplicate keys and numeric overflow with exit 2, including in extra fields. For duplicates, `line` and `column` locate the repeat and `first` locates the original. Pass raw files to the CLI because decoding to an object first can erase duplicates.

## Run without Node.js

Download the <a href="./fae_behavior.py" download="fae_behavior.py">Python 3.10+ reader</a> and [MIT notice](/LICENSE.txt). It uses the standard library and accepts recorded JSON files only. From the repository root, the first command passes. The second intentionally reports FAE202 at step 3.

```bash
python python/fae_behavior.py --spec contracts/behavior/switch-user.json --trace examples/behavior/reference.json --json
python python/fae_behavior.py --spec contracts/behavior/switch-user.json --trace examples/behavior/stale.json --json
```

For exact comparison append `--baseline reference.json`. Installing the built Python wheel also provides the `fae-behavior` command. Use Node for live adapters, recording or repair.

## Interoperability rules

1. Read UTF-8 JSON with unique keys. Avoid the reserved key `__proto__`. Use finite binary64 numbers and keep integer identifiers beyond the safe range as strings. Numeric comparison is exact, including signed zero. Boolean true differs from 1. Compare strings without case folding or normalization.

2. Require version 1 and reject unknown scenario, step or alias fields. Never silently downgrade. A [Trace](/trace.schema.json) must contain at least one complete observation for each step. Ignore extra observation metadata. A present state may be null. Validate the whole trace before comparing.

3. Compare by position. A wrong or additional action yields FAE201 at the action path. Skip its state. Otherwise recursively check the expected fields, including inside arrays. A length mismatch yields one FAE202 at the array path. Compare equal-length arrays by index. With a baseline, first require that it passes the scenario, then check all its state keys in both directions. Aliases never modify a trace implicitly.

4. Start paths at `$`. Append numeric indexes in brackets, ASCII identifier keys with a dot, and other keys as JSON strings in brackets. Example: `$[0].state["unit.price"]`. Do not print full traces or credentials in reports.

## Test another implementation

Download the [labelled cases](/behavior-v1.json). For each case run spec and trace with the optional baseline. Compare exit and the unordered diagnostic tuples, preserving duplicate counts. Messages, display formatting and source coordinates may vary.

| Exit | Verdict | Diagnostic tuple |
| --- | --- | --- |
| 0 | Pass | None |
| 1 | Drift | [code, step, path] for FAE201 or FAE202 |
| 2 | Review | [FAE002] for unsupported scenarios or [FAE001] for invalid evidence |

Run `npm run verify:conformance` after building to check both readers. A missing observation needs review. A missing expected field inside a recorded state is drift. Agreement on these cases does not guarantee every implementation is equivalent.
