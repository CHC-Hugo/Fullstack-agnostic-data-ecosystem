"""FAE behavior v1 reference reader. Requires Python 3.10+ and only the standard library."""
import argparse
import json
import math
from pathlib import Path
import re
import sys

_MISSING = object()
_SENSITIVE = re.compile(r"password|token|secret|authorization|cookie|email|api[_-]?key", re.I)


class Review(ValueError):
    """An unsupported or incomplete input prevents a behavioral verdict."""

    def __init__(self, message, path="$", code="FAE001"):
        super().__init__(message)
        self.path = path
        self.code = code


def _key(name):
    if re.fullmatch(r"[a-zA-Z_$][\w$]*", name, re.ASCII):
        return "." + name
    return "[" + json.dumps(name, ensure_ascii=False) + "]"


def _number(value):
    return type(value) in (float, int)


def _json(value, path="$"):
    if isinstance(value, dict):
        return all(isinstance(k, str) and k != "__proto__" and _json(v, path + _key(k)) for k, v in value.items())
    if isinstance(value, list):
        return all(_json(v, f"{path}[{i}]") for i, v in enumerate(value))
    if _number(value):
        if not math.isfinite(value):
            issue = Review("Number outside the finite binary64 range", path)
            issue.details = dict(reason="non-finite", suggestion={"kind": "check-number-range"},
                                 help="Use a finite number or encode an exact identifier as a string.")
            raise issue
        return True
    return value is None or isinstance(value, (str, bool))


def _name(value):
    return isinstance(value, str) and bool(value)


def _scenario(spec):
    def require(valid, path):
        if not valid:
            raise Review("Expected a supported v1 scenario with nonempty expectations", path, "FAE002")

    require(isinstance(spec, dict) and spec.keys() <= {"version", "scenario", "steps", "aliases"}, "$")
    require(_number(spec.get("version")) and spec["version"] == 1, "$.version")
    require(_name(spec.get("scenario")), "$.scenario")
    require(isinstance(spec.get("steps"), list) and spec["steps"], "$.steps")
    for i, step in enumerate(spec["steps"]):
        path = f"$.steps[{i}]"
        require(isinstance(step, dict) and step.keys() <= {"action", "input", "expect"}, path)
        require(_name(step.get("action")), path + ".action")
        require(isinstance(step.get("expect"), dict) and step["expect"], path + ".expect")
    aliases = spec.get("aliases", [])
    require(isinstance(aliases, list), "$.aliases")
    for i, rule in enumerate(aliases):
        path = f"$.aliases[{i}]"
        require(isinstance(rule, dict) and rule.keys() == {"parent", "from", "to"}, path)
        require(isinstance(rule["parent"], list) and all(isinstance(k, str) for k in rule["parent"]), path + ".parent")
        for key in ("from", "to"):
            require(_name(rule[key]), path + "." + key)


def _show(value, path):
    if value is _MISSING:
        return "missing"
    if value is None:
        return "null"
    if isinstance(value, list):
        return f"array (length {len(value)})"
    if isinstance(value, dict):
        return "object"
    if _SENSITIVE.search(path):
        return "redacted"
    return json.dumps(value, ensure_ascii=False)[:120]


def _compare(expected, actual, path, exact, emit):
    if isinstance(expected, dict) and isinstance(actual, dict):
        for name, value in expected.items():
            _compare(value, actual.get(name, _MISSING), path + _key(name), exact, emit)
        if exact:
            for name in actual:
                if name not in expected:
                    emit(path + _key(name), _MISSING, actual[name])
        return
    if isinstance(expected, list) and isinstance(actual, list) and len(expected) == len(actual):
        for i, (left, right) in enumerate(zip(expected, actual)):
            _compare(left, right, f"{path}[{i}]", exact, emit)
        return
    # Python treats True as 1. JSON booleans and numbers have distinct types.
    if _number(expected) and _number(actual):
        equal = float(expected) == float(actual) and math.copysign(1, expected) == math.copysign(1, actual)
    else:
        equal = type(expected) is type(actual) and expected == actual
    if not equal:
        emit(path, expected, actual)


def _run(spec, trace, reference=None):
    steps = spec["steps"]
    if not isinstance(trace, list):
        raise Review("Expected an array of observations")
    if len(trace) < len(steps):
        raise Review("Incomplete trace", f"$[{len(trace)}]")
    diagnostics = []
    for i, row in enumerate(trace):
        if not isinstance(row, dict) or not _name(row.get("action")) or "state" not in row:
            raise Review("Malformed observation", f"$[{i}]")
        action = steps[i]["action"] if i < len(steps) else _MISSING

        def emit(path, expected, actual, code="FAE202"):
            reason, kind = "value-mismatch", "check-mapper"
            help_text = "Check the mapper, units and stale state at this step."
            if code == "FAE201":
                reason, kind = "action-order", "check-action-order"
                help_text = "Record actions in scenario order."
            elif (_number(expected) and _number(actual) and expected == actual == 0
                  and not _SENSITIVE.search(path)):
                reason, kind = "signed-zero", "check-number-normalization"
                help_text = "Check whether rounding or serialization changed negative zero."
            elif actual is _MISSING:
                reason, kind = "missing-field", "restore-field"
                help_text = "Restore the missing field in the response mapper."
            elif expected is _MISSING:
                reason, kind = "extra-field", "check-projection"
                help_text = "Review the new field against the approved projection."
            elif path.endswith(".data") and expected is None:
                reason, kind = "unexpected-data", "clear-previous-result"
                help_text = "Clear the previous result before exposing a new selection."
            diagnostics.append({
                "code": code, "path": path, "step": i + 1,
                "action": "end" if action is _MISSING else action,
                "expected": _show(expected, path), "actual": _show(actual, path),
                "help": help_text, "reason": reason, "suggestion": {"kind": kind},
            })

        if action != row["action"]:
            emit(f"$[{i}].action", action, row["action"], "FAE201")
            continue
        expected = steps[i]["expect"] if reference is None else reference[i]["state"]
        _compare(expected, row["state"], f"$[{i}].state", reference is not None, emit)
    return {"scenario": spec["scenario"], "passed": not diagnostics, "steps": len(steps),
            "diagnostics": diagnostics}


def verify(spec, trace, *, baseline=_MISSING):
    """Compare decoded JSON. Raise Review if evidence cannot support a verdict."""
    if not _json(spec) or not _json(trace) or (baseline is not _MISSING and not _json(baseline)):
        raise Review("Expected finite JSON values without reserved keys")
    _scenario(spec)
    if baseline is _MISSING:
        return _run(spec, trace)
    if not _run(spec, baseline)["passed"]:
        raise Review("Baseline fails its own scenario")
    return _run(spec, trace, baseline)


def _duplicate(text, file):
    # Only rescan invalid input. Quoted strings can contain escaped keys and braces.
    scopes = []
    def position(offset):
        prefix = text[:offset]
        return dict(line=prefix.count("\n") + 1,
                    column=len(prefix.rsplit("\n", 1)[-1].encode("utf-16-le")) // 2 + 1)

    for match in re.finditer(r'"(?:[^"\\]|\\.)*"\s*:?|[{}]', text):
        token = match.group()
        if token == "{":
            scopes.append({})
        elif token == "}":
            scopes.pop()
        elif token.endswith(":"):
            name = json.loads(token[:-1])
            if name in scopes[-1]:
                issue = Review("Duplicate JSON key")
                issue.details = dict(file=str(file), **position(match.start()),
                                     reason="duplicate-key", suggestion={"kind": "disambiguate-keys"},
                                     first=position(scopes[-1][name]),
                                     help="Remove the duplicate key or assign distinct names before verification.")
                raise issue
            scopes[-1][name] = match.start()
    raise Review("Duplicate JSON key")


def _load(file):
    # Retain the sign of JSON -0 as in the JavaScript reader.
    def integer(token):
        return int(token) if token != "-0" and len(token) < 16 else float(token)

    text = Path(file).read_text(encoding="utf-8")
    def unique(pairs):
        values = dict(pairs)
        if len(values) != len(pairs):
            _duplicate(text, file)
        return values

    return json.loads(text, parse_int=integer, object_pairs_hook=unique)


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--spec", required=True)
    parser.add_argument("--trace", required=True)
    parser.add_argument("--baseline")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    try:
        baseline = _MISSING if args.baseline is None else _load(args.baseline)
        report = verify(_load(args.spec), _load(args.trace), baseline=baseline)
        exit_code = 0 if report["passed"] else 1
    except (Review, OSError, ValueError, OverflowError, RecursionError) as error:
        issue = error if isinstance(error, Review) else Review("Cannot read valid UTF-8 JSON")
        report = {"passed": False, "diagnostics": [{
            "code": issue.code, "message": str(issue), "path": issue.path,
            "help": "Check input files, v1 syntax and observation coverage.",
            **getattr(issue, "details", {}),
        }]}
        exit_code = 2
    if args.json:
        print(json.dumps(report, allow_nan=False))
    elif report["passed"]:
        print(f"PASS {report['scenario']} ({report['steps']} steps)")
    else:
        for d in report["diagnostics"]:
            if "first" in d:
                print(f"  --> {d['file']}:{d['line']}:{d['column']}\n"
                      f"   = first occurrence at {d['first']['line']}:{d['first']['column']}", file=sys.stderr)
            detail = d.get("message") or ("Signed zero mismatch" if d.get("reason") == "signed-zero"
                                          else "Behavior differs from " + report["scenario"])
            print(f"error[{d['code']}]: {detail}", file=sys.stderr)
            if "step" in d:
                print(f"   = step {d['step']}: {d['action']}", file=sys.stderr)
            print(f"   | {d['path']}\n   | {'^' * len(d['path'])}", file=sys.stderr)
            if "expected" in d:
                print(f"   = expected: {d['expected']}\n   = actual: {d['actual']}", file=sys.stderr)
            print(f"   = help: {d['help']}", file=sys.stderr)
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
