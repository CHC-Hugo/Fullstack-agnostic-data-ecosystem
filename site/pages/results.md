# Migration study and dataset

## JSON Server client and data migration

We moved posts and comments from 0.17.4 to 1.0.0-beta.3. The old client saw changes in seven of eight actions, with 15 diagnostics. One post returned HTTP 200 but lost its only comment. The [beta notes](https://github.com/typicode/json-server/blob/v1.0.0-beta.3/README.md#notable-differences-with-v017) describe string IDs and pagination. The numeric foreign key no longer matched the string post ID in our data.

We migrated both keys, changed pagination and descending sort parameters, used `_embed` for the parent and restored the old page shape and safe integer IDs in the client. Detail, pagination, sort, both relationships, PATCH, read-back and 404 all matched. Retaining numeric foreign keys alone broke both relationships again.

Each configuration ran twice on loopback HTTP with fresh in-memory data. We compared status and successful response data, checking only status for 404. About 30 seconds elapsed from first observing drift to the first passing adaptation. We had read the upgrade notes beforehand, excluded setup and had no manual timing control. This synthetic beta study is separate from the 53 pairs below.

```bash
npm ci
npm run build -w @faehq/verify
npm ci --prefix benchmarks/json-server --ignore-scripts
node benchmarks/json-server/run.mjs
node scripts/benchmark-reader.mjs
```

Inspect the observations before and after migration and the diagnostics in `dist/json-server.json`. The compatibility workflow repeats the study.

## Reader performance

| 2,000 observations | Original median | Optimized median | Peak RSS (MiB) |
| --- | ---: | ---: | ---: |
| In-memory comparison | 10.38 ms | 5.50 ms | 84.5 → 72.9 |
| Matching JSON | 29.66 ms | 19.05 ms | 158.6 → 127.0 |
| Last row differs | 34.23 ms | 21.29 ms | 166.0 → 137.4 |
| Every row differs | 789.20 ms | 25.56 ms | 242.6 → 155.2 |

[Samples and revisions](/reader.json) were collected on Windows with Node 24.14.0. Each case used a separate process with two warmups and seven timed runs. JSON timings include parsing the candidate trace, exact comparison and locating fields. They exclude network, file reads, startup and report formatting. RSS covers the entire process. With `FAE_ROWS=10000` and every row differing, the optimized reader took 103.80 ms and peaked at 286.7 MiB. This single-host measurement cannot predict total migration time.

## Black style migration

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
python benchmarks/matrix/run.py --dotnet dotnet/Api/bin/Release/net10.0/Fae.Api --pilot
```

Read `dist/compatibility.json` after the full run. To replay the quote failure reduced from three steps to one, run the following command. Expect exit 1 at `$[0].state.stdout`.

```bash
node packages/verify/fae.mjs baseline compare dist/black/minimal.json benchmarks/black/reference.mjs benchmarks/black/candidate.mjs
```
