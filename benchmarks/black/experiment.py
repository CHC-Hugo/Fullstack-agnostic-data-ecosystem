"""Run inside the offline image. Both test methods use the very same wheel tree."""
import json
from pathlib import Path
import platform
import subprocess
import sys
from time import perf_counter
import xml.etree.ElementTree as ET

from fae_behavior import verify

root = Path(__file__).parent
read = lambda name: json.loads((root / name).read_text())
scenario = read("reviewed.json")["spec"]
unicode_step = read("unicode.json")["steps"][0]
rows = []
comparisons = []
for version, (revision, _) in read("versions.json").items():
    for variant in ("clean", "check", "quotes"):
        cwd = f"/pilot/{version}/{variant}"
        start = perf_counter()
        result = subprocess.run([sys.executable, "-m", "pytest", "-p", "no:cacheprovider",
                                 "tests/test_black.py", "-k", "code_option",
                                 "--junitxml=/tmp/upstream.xml", "-q"], cwd=cwd, capture_output=True)
        elapsed = perf_counter() - start
        suite = ET.parse("/tmp/upstream.xml").getroot()
        failed = [t.get("name") for t in suite.iter("testcase") if t.find("failure") is not None]
        count = len(suite.findall(".//testcase"))
        if variant == "clean" and failed:
            raise RuntimeError(f"Upstream control failed on Black {version}: {failed}")
        if (result.returncode != int(bool(failed)) or count != 11 or
                suite.findall(".//error") or suite.findall(".//skipped")):
            raise RuntimeError(result.stdout.decode()[-1800:])
        detected = []
        duration = 0
        for step in [*scenario["steps"], unicode_step]:
            name = step["action"]
            spec = dict(version=1, scenario="black-" + name, steps=[step])
            start = perf_counter()
            p = subprocess.run([sys.executable, "-m", "black", "--config", "tests/data/empty_pyproject.toml",
                                *step["input"]], cwd=cwd, capture_output=True, text=True, timeout=15)
            if p.returncode not in (0, 1) or p.stderr:
                raise RuntimeError(p.stderr)
            trace = [{"action": name, "state": {"exit": p.returncode, "stdout": p.stdout}}]
            report = verify(spec, trace)
            approved = version == "25.1.0" and name == "unicode"
            if approved:
                assert p.stdout == 'name = "\\uabcd"\n' and p.returncode == 0
            elif not report["passed"]:
                detected.append(name)
            ms = round((perf_counter() - start) * 1000, 3)
            duration += ms
            rows.append(dict(stack="black-" + version, versions={"black": version, "python": platform.python_version()},
                             revision=revision, scenario=spec["scenario"], version=1, seed="black-cli-v1",
                             variant=variant, expected="drift" if approved or name == variant else "pass",
                             actual="pass" if report["passed"] else "drift", durationMs=ms, approved=approved,
                             command="python benchmarks/black/run.py"))
        comparisons.append(dict(version=version, variant=variant, upstreamTests=count, failed=failed,
                                upstreamMs=round(elapsed * 1000, 3), faeMs=round(duration, 3), detected=detected))
print(json.dumps(dict(comparisons=comparisons, rows=rows)))
