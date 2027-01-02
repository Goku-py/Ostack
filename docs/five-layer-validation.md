# Five-layer validation

The source extension was evaluated against Ostack commit `e46eb1fa0f7fe133dbf1ba13e3c5696e096a3fc9`. The source snapshot was checked against the Git blob hashes before changes.

## Local results

| Check | Result |
|---|---|
| `npm test` | 137 passed, 0 failed |
| `python -m unittest discover -s tests/bootstrap` | 42 passed |
| `python -m unittest discover -s tests/installer-python` | 4 passed |
| `node benchmarks/five-layer.mjs` | All 3 synthetic workloads passed |

The [benchmark output](../validation/five-layer-benchmark.json) records observed callback concurrency, elapsed time, review decisions and batch isolation. The runs used Node.js 26.15.1 on Windows. The 200-wide fixture used 200 in-process callbacks. It launched zero native coding agents and zero model invocations. Model cost and browser verification were not measured.

## Limits

These checks establish local behavior for the supplied fixtures. They do not establish production throughput, native host compatibility, security isolation or automatic merge readiness. The version-pinned V1.1 installer candidate was left unchanged. No remote branch, scheduled task or deployment was modified.
