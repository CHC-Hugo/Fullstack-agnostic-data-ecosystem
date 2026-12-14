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
