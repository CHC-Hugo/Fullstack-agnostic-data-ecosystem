"""Collect only verdicts and metadata. Traces stay in memory."""
import argparse
import asyncio
import hashlib
import os
import tempfile
import uuid
from collections import Counter
from importlib.metadata import version
import json
from pathlib import Path
import platform
import subprocess
import sys

sys.path.insert(0, str(Path("python").resolve()))
from fae_behavior import verify
from verify import main as serve

parser = argparse.ArgumentParser()
parser.add_argument("--dotnet")
parser.add_argument("--smoke", action="store_true")
parser.add_argument("--pilot", action="store_true")
args = parser.parse_args()
revision = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
node = subprocess.check_output(["node", "--version"], text=True).strip()
rows = []


def dotnet_version():
    path = Path(args.dotnet)
    config = path.with_name(path.name.removesuffix(".exe") + ".runtimeconfig.json")
    settings = json.loads(config.read_text())["runtimeOptions"]
    for framework in settings.get("includedFrameworks", []):
        if framework["name"] == "Microsoft.AspNetCore.App":
            return framework["version"]
    runtimes = subprocess.check_output(["dotnet", "--list-runtimes"], text=True)
    versions = [s.split()[1] for s in runtimes.splitlines() if s.startswith("Microsoft.AspNetCore.App 10.0.")]
    return max(versions, key=lambda v: int(v.split(".")[2]))


async def collect(port, api_port=None):
    stacks = ["fastapi", "django", "flask"]
    if api_port:
        stacks += ["minimal", "controllers"]
    for stack in stacks:
        asp = stack in ("minimal", "controllers")
        versions = {"aspnet": dotnet_version()} if asp else {"python": platform.python_version(), stack: version(stack)}
        versions["node"] = node
        proc = await asyncio.create_subprocess_exec(
            "node", "benchmarks/matrix/observe.mjs", stack, str(api_port if asp else port),
            "smoke" if args.smoke else "full", stdout=asyncio.subprocess.PIPE)
        try:
            data, _ = await asyncio.wait_for(proc.communicate(), 90)
        except asyncio.TimeoutError:
            proc.kill()
            await proc.wait()
            raise
        if proc.returncode:
            raise RuntimeError(f"{stack} capture incomplete")
        cases = json.loads(data)
        assert len(cases) == (3 if args.smoke else 9)
        for case in cases:
            spec, samples = case["spec"], case["samples"]
            assert len(samples) == 2
            for sample in samples:
                result = verify(spec, sample["trace"])
                assert sample["verdict"] == ("pass" if result["passed"] else "drift"), spec["scenario"]
            one, two = samples
            stable = one["trace"] == two["trace"] and one["verdict"] == two["verdict"]
            rows.append(dict(stack=stack, versions=versions, revision=revision, scenario=spec["scenario"],
                             version=spec["version"], seed="provider-parity-v1", variant="clean",
                             expected="pass", actual=one["verdict"] if stable else "unstable",
                             durationMs=round((one["ms"] + two["ms"]) / 2, 3), approved=False,
                             command="python benchmarks/matrix/run.py" +
                                     (" --dotnet dotnet/Api/bin/Release/net10.0/Fae.Api" if asp else "")))


asyncio.run(serve(args.dotnet, collect))
study = None
if args.pilot:
    run_id = uuid.uuid4().hex
    with tempfile.TemporaryDirectory() as directory:
        receipt = Path(directory, "sha256")
        subprocess.run([sys.executable, "benchmarks/black/run.py"], check=True,
                       env=dict(os.environ, FAE_STUDY_ID=run_id, FAE_STUDY_RECEIPT=str(receipt)))
        payload = Path("dist/black/results.json").read_bytes()
        digest = hashlib.sha256(payload).hexdigest()
        if digest != receipt.read_text():
            raise RuntimeError("Black results changed during collection")
    pilot = json.loads(payload)
    if pilot["revision"] != revision or pilot["runId"] != run_id:
        raise RuntimeError("Black results belong to a different revision or run")
    pins = json.loads(Path("benchmarks/black/versions.json").read_text())
    clean = [row for row in pilot["rows"] if row["variant"] == "clean"]
    if len(clean) != 8 or any(row["revision"] != pins[row["versions"]["black"]][0] for row in clean):
        raise RuntimeError("Incomplete or unpinned Black results")
    rows.extend(clean)
    study = dict(runId=run_id, sha256=digest)
keys = {(r["stack"], r["scenario"]) for r in rows}
assert len(rows) == len(keys)
counts = Counter(row["actual"] for row in rows)
totals = {key: counts[key] for key in ("pass", "drift", "review", "skipped", "unsupported", "unstable")}
assert sum(totals.values()) == len(rows)
unexpected = sum(r["actual"] != r["expected"] for r in rows)
report = dict(revision=revision, distinct=len(keys), totals=totals, unexpected=unexpected, rows=rows)
if study:
    report["study"] = study
Path("dist").mkdir(exist_ok=True)
Path("dist/compatibility.json").write_text(json.dumps(report, indent=2) + "\n")
print(len(rows), "pairs", totals, "unexpected", unexpected)
if unexpected or (args.pilot and not args.smoke and len(keys) < 30):
    sys.exit(1)
