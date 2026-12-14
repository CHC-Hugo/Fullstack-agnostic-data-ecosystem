"""Cross-check the public JSON Schemas with the labelled interoperability cases."""
import json
from pathlib import Path

from jsonschema import Draft202012Validator

root = Path(__file__).resolve().parents[1]


def load(name):
    return json.loads((root / name).read_text(encoding="utf-8"))


def validator(name):
    schema = load(name)
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


scenario = validator("packages/verify/behavior.schema.json")
trace = validator("contracts/conformance/trace.schema.json")
cases = load("contracts/conformance/behavior-v1.json")
for case in cases:
    valid = scenario.is_valid(case["spec"])
    if valid == (case["diagnostics"] == [["FAE002"]]):
        raise ValueError(f"{case['id']}: inconsistent scenario schema")
    if case["exit"] != 2:
        trace.validate(case["trace"])
    if "baseline" in case:
        trace.validate(case["baseline"])
    if case["id"] in {"missing-action", "missing-state", "null-row", "not-array", "missing-observation"}:
        if trace.is_valid(case["trace"]):
            raise ValueError(f"{case['id']}: malformed trace accepted")
for file in (root / "contracts/behavior").glob("*.json"):
    scenario.validate(json.loads(file.read_text(encoding="utf-8")))
print(f"PASS public behavior and trace schemas against {len(cases)} fixtures")
