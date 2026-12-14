# Migration study and dataset

Black 24.10.0 → 25.1.0 exposed one intentional formatting change. A separate experiment found that a consumer check caught a seeded quote regression missed by the selected upstream tests. We found no new upstream bug.

## What changed

We checked formatting, `--check` exit status, quote preservation and Unicode escapes with the upstream empty configuration. The [2025 style](https://github.com/psf/black/blob/8a737e727ac5ab2f1d4cf5876720ed276dc8dc4b/CHANGES.md#2510) changes `\uABCD` to `\uabcd`. We approved only the exact new output and exit code for that input. The record still says `drift`.

| Across two releases | Black tests | FAE |
| --- | ---: | ---: |
| Forced successful exit detected | 2/2 | 2/2 |
| Ignored quote option detected | 0/2 | 2/2 |
| False alarms on clean builds after review | 0/2 | 0/2 |
| Total time across six runs | 5.58 s | 9.08 s |

Each release had one clean build and two independently modified copies. We ran only the 11 `tests/test_black.py -k code_option` cases and four separate CLI processes per build. Process startup affects time. Keep the upstream suite and add checks for options consumers depend on. This single run cannot establish time savings.

Shared setup took 13.07 s to download the pinned sources and build without layer reuse on a host with the base image cached. Integration used two adapters and a projection of `status` and `stdout` (16 nonblank lines total), plus fixtures and the [experiment harness](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/tree/ff8b500e63c35af4d83bb1073f45e61f5ded1dce/benchmarks). No SDK was installed in Black. Engineering hours were not measured.

## Coverage

[53 distinct pairs](/compatibility.json) · [Black runs including injected faults](/black.json) · [One-step replay](/minimal.json)

Nine HTTP scenarios ran twice on FastAPI, Django, Flask and two ASP.NET Core endpoints (Minimal APIs and Controllers). They cover switching users, missing records, extra or renamed fields, invalid types, subscription order and order totals. JavaScript and Python checked each trace. HTTP durations average two captures with JS verification.

45 HTTP pairs plus eight clean Black pairs yielded 52 passes and one approved difference. Zero unexpected, unstable, skipped, unsupported or pending cases. Repeats and 16 fault samples are excluded. Pull requests run nine pairs. Monday and manual runs upload fresh artifacts without replacing this reviewed snapshot.

## Reproduce from the repository root

Use Node 22.13+, Python 3.14 in a virtual environment, .NET 10 SDK and Linux containers with Docker. The build needs network access. Black runs offline. Append `.exe` to the API path on Windows.

```bash
npm ci
npm run build
python -m pip install -r python/requirements.txt
python benchmarks/matrix/run.py --smoke
dotnet restore dotnet/Api/Fae.Api.csproj --locked-mode
dotnet build dotnet/Api/Fae.Api.csproj -c Release --no-restore
python benchmarks/black/run.py
python benchmarks/matrix/run.py --dotnet dotnet/Api/bin/Release/net10.0/Fae.Api --pilot
```

Read `dist/compatibility.json` after the full run. To replay the quote failure reduced from three steps to one, run the following command. Expect exit 1 at `$[0].state.stdout`.

```bash
node packages/verify/fae.mjs baseline compare dist/black/minimal.json benchmarks/black/reference.mjs benchmarks/black/candidate.mjs
```
