"""Run from the repository root with Docker, Python 3.10+ and the built verifier."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import uuid
from time import perf_counter
from urllib.request import urlopen

here = Path("benchmarks/black").resolve()
revision = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
run_id = os.environ.get("FAE_STUDY_ID") or uuid.uuid4().hex
out = Path("dist/black")
out.mkdir(parents=True, exist_ok=True)
start = perf_counter()
with tempfile.TemporaryDirectory() as tmp:
    for file in ("Dockerfile", "build.py"):
        shutil.copy(here / file, tmp)
    for version, (sha, digest) in json.loads((here / "versions.json").read_text()).items():
        with urlopen("https://codeload.github.com/psf/black/tar.gz/" + sha, timeout=60) as response:
            archive = response.read()
        if hashlib.sha256(archive).hexdigest() != digest:
            raise RuntimeError("Archive checksum mismatch for " + sha)
        Path(tmp, version + ".tar.gz").write_bytes(archive)
    image_file = Path(tmp).parent / (Path(tmp).name + ".iid")
    try:
        subprocess.run(["docker", "build", "--no-cache", "--iidfile", str(image_file),
                        "-t", "fae-black-pilot", tmp], check=True)
        image = image_file.read_text().strip()
    finally:
        image_file.unlink(missing_ok=True)
setup = round(perf_counter() - start, 3)
command = [
    "docker", "run", "--rm", "--network", "none", "-v", f"{here}:/case:ro",
    "-v", f"{Path('python/fae_behavior.py').resolve()}:/case-reader/fae_behavior.py:ro",
    "-e", "PYTHONPATH=/case-reader"]
execute = [image, "python", "/case/experiment.py"]
control = subprocess.run([*command, "-v",
                          f"{here / 'failing-control.py'}:/pilot/24.10.0/clean/tests/test_black.py:ro",
                          *execute], capture_output=True, text=True, timeout=90)
if control.returncode != 1 or "Upstream control failed on Black 24.10.0: ['test_code_option_control[0]']" not in control.stderr:
    raise RuntimeError("Failed to reject the broken upstream control. " + control.stderr[-800:])
data = json.loads(subprocess.check_output([*command, *execute]))
data["setupSeconds"] = setup
print(json.dumps(data["comparisons"], indent=2))
if any(r["actual"] != r["expected"] for r in data["rows"]):
    raise RuntimeError("Unexpected Black verdict. Inspect the results before approval.")
with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(["node", "node_modules/typescript/bin/tsc", "--skipLibCheck", "--module", "esnext",
                    "--target", "ES2022", "--outDir", str(out), str(here / "consumer.ts")], check=True)
    manifest = Path(tmp, "consumers.json")
    subprocess.run(["node", "packages/verify/fae.mjs", "discover", str(here / "targets.json"), str(manifest)], check=True)
    assert set(json.loads(manifest.read_text())[0]["paths"]) == {"$.status", "$.stdout"}
    os.environ["FAE_PILOT_IMAGE"] = image
    minimal = Path(tmp, "minimal.json")
    args = ["node", "packages/verify/fae.mjs", "baseline"]
    report = json.loads(subprocess.check_output([*args, "minimize", str(here / "reviewed.json"),
                        str(here / "reference.mjs"), str(here / "candidate.mjs"), str(minimal)]))
    assert report["keptSteps"] == [2]
    replay = subprocess.run(["node", "packages/verify/fae.mjs", *report["replay"][1:]], capture_output=True)
    assert replay.returncode == 1 and json.loads(replay.stdout)["candidate"]["diagnostics"][0]["path"] == "$[0].state.stdout"
    shutil.copy(minimal, out / "minimal.json")
data.update(revision=revision, runId=run_id)
payload = (json.dumps(data, indent=2) + "\n").encode()
(out / "results.json").write_bytes(payload)
if receipt := os.environ.get("FAE_STUDY_RECEIPT"):
    with Path(receipt).open("x") as handle:
        handle.write(hashlib.sha256(payload).hexdigest())
print("PASS quote regression reduced to one action. Setup seconds:", setup)
