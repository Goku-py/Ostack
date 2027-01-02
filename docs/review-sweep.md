# Review sweep

The local planner reads a versioned JSON snapshot and prints recommendations. It performs no network requests, writes, merges or scheduling. A trusted operator or authorized collector must obtain current PR state, the complete finding list, actual CI results and an independent review. The planner cannot authenticate these claims or prove that the referenced evidence exists.

## Run

From the repository root, run `node tools/review-sweep.mjs snapshot.json`. Invalid JSON or an invalid record exits with a nonzero status. The program prints a JSON object with `version` and sorted `decisions`. A decision contains the PR number, head revision, action, reason codes and sorted finding IDs.

The following is a fictional example. Replace the revision, identities, timestamps and evidence references with independently observed values before using it for a real PR.

```json
{
  "version": 1,
  "pullRequests": [
    {
      "number": 42,
      "head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "author": "example-author",
      "builder": "example-builder",
      "risk": "R1",
      "paths": ["src/view.ts"],
      "mergeState": "CLEAN",
      "state": {
        "head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "observedAt": "2027-01-02T06:00:00Z",
        "complete": true
      },
      "ci": {
        "head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "PASS",
        "observedAt": "2027-01-02T06:00:00Z",
        "evidence": ["ci:run-42"]
      },
      "verification": {
        "head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "reviewer": "example-reviewer",
        "status": "PASS",
        "observedAt": "2027-01-02T06:00:00Z",
        "evidence": ["review:42"]
      },
      "findings": []
    }
  ]
}
```

## Input and actions

- `head` is a lowercase 40- or 64-character hexadecimal revision. The state, checks and findings must refer to that head.
- `state.complete` records the collector's assertion that the changed paths, risk, merge state and finding list are current and complete. Missing or stale state produces `WAIT`.
- `risk` is `R1`, `R2`, `R3`, `R4` or `UNKNOWN`. Higher or unknown risk requires human review. Sensitive path detection is a conservative hint and cannot classify arbitrary code.
- `mergeState` is `CLEAN`, `CONFLICT` or `UNKNOWN`. Check status is `PASS`, `FAIL`, `PENDING` or `UNKNOWN`. Passing and failing checks need opaque evidence references.
- Findings contain an `id`, `head`, `status` of `OPEN`, `RESOLVED` or `UNKNOWN`, and `severity` of `BLOCKING`, `NONBLOCKING` or `UNKNOWN`. Identical findings are deduplicated. Conflicting duplicates are rejected.
- The default freshness window is 30 minutes. The API accepts `nowMs` and `maxAgeMs` options for deterministic tests. Timestamps must be UTC ISO strings. Future or stale observations cannot qualify as ready.

`REPAIR` identifies a current failed check, blocking finding or merge conflict. `INVESTIGATE` identifies an open nonblocking finding. `HUMAN_REVIEW` covers elevated risk, sensitive paths or self-review. `WAIT` covers incomplete or stale evidence. `READY_FOR_LANDING_QUEUE` is a recommendation for a separate integration gate. Recheck the current head and target branch before acting.

Reviewer identity is compared with the author and builder labels. These labels and evidence references come from the caller. They provide no identity authentication or permission to merge.
