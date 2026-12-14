"""Portable FAE input contracts. Only locally shipped schemas are executable."""
from functools import lru_cache
import json
from pathlib import Path

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[1]
BASELINES = {name: ROOT / "contracts" / f"{name}.v1.json" for name in ("user", "order")}


@lru_cache
def validator(name):
    schema = json.loads(BASELINES[name].read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


def validate(name, payload):
    """Raise ValidationError at the first incompatible field, otherwise preserve the payload."""
    validator(name).validate(payload)
    return payload


def diagnostic(error):
    """Describe a failing v1 field without echoing the payload."""
    types = {str: "string", int: "number", float: "number", bool: "boolean",
             list: "array", dict: "object", type(None): "null"}
    result = {"code": "FAE110", "path": error.json_path, "rule": error.validator,
              "expected": error.validator_value, "actual": types.get(type(error.instance), "unknown")}
    if error.validator == "required":
        missing = [key for key in error.validator_value if key not in error.instance]
        result.update(missing=missing, actual="missing", expected=error.schema["properties"][missing[0]]["type"],
                      path=error.json_path + "." + missing[0])
    result["help"] = f"Return {result['path']} as {result['expected']} from the provider before mapping the entity."
    return result
