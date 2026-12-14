"""Exercise the same exported declaration in Python and the .NET CLI."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

from jsonschema import ValidationError
from fae_contracts import ROOT, diagnostic, load_contract


def verify(executable):
    with TemporaryDirectory() as tmp:
        path = Path(tmp) / "member.json"
        subprocess.run(["node", "scripts/export-schema.mjs", "examples/member.mjs", path],
                       cwd=ROOT, check=True)
        contract = load_contract(path)
        raw = {"id": "a", "display_name": "Ada", "email": "a@example.com"}
        for payload, expected in [
            (raw, None),
            ({**raw, "phone": "123", "friend_ids": ["b"]}, None),
            ({**raw, "friend_ids": [42]}, "$.friend_ids[0]"),
            ({**raw, "phone": 12}, "$.phone"),
            ({"id": "a", "email": "a@example.com"}, "$.display_name"),
        ]:
            result = subprocess.run([executable, "--schema", path], input=json.dumps(payload),
                                    text=True, capture_output=True, timeout=15)
            if expected is None:
                contract.validate(payload)
                assert result.returncode == 0, result.stderr
                assert json.loads(result.stdout) == payload
                continue
            assert result.returncode == 1, result.stderr
            failure = json.loads(result.stderr)
            try:
                contract.validate(payload)
            except ValidationError as error:
                report = diagnostic(error)
                assert failure["path"] == expected
                for key in ["path", "code", "expected", "actual"]:
                    assert report[key] == failure[key], (key, report, failure)
            else:
                raise AssertionError(f"Accepted invalid field {expected}")
    print("PASS Member declaration, Python and .NET contract diagnostics")


if __name__ == "__main__":
    verify(sys.argv[1])
