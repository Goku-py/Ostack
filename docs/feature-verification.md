# Feature verification maps

Use a feature map when a task needs explicit coverage of user-visible behavior.
The [template](../templates/feature-verification-map.json) is illustrative and
contains placeholders that intentionally fail validation.

## Record the scope

Create the map from the approved task criteria. Give every feature and check a
unique ID. Each feature needs a success check. Error, persistence and
accessibility checks must be present where applicable. For each absent kind,
record a specific reason in `notApplicable`. Review applicability with the
human or independent reviewer; the validator cannot determine whether a reason
is true. Include more than one check of a kind when the feature needs it.

Bind the map digest to the approved task record outside the product candidate.
After building, set the map's revision to the observed candidate SHA-256 and
obtain approval for that revision-bound digest. Any map or candidate change
requires a fresh binding and review. Keeping the map outside the candidate
avoids a self-referential product hash.

## Review the candidate

Import `featureMapDigest` and `validateFeatureVerification` from
[`feature-map.mjs`](../core/verification/feature-map.mjs). The first returns
the SHA-256 of canonical JSON with sorted object keys and preserved array
order. The second takes `(map, report, context)` and returns `{ ok, ... }`.

The caller supplies a context with `taskId`, `revision`, `mapDigest`,
`builder` and `verifier`. Obtain these from the approved task and independently
observed candidate and reviewer. The report contains `taskId`, `revision`,
`mapDigest`, `verifier` and a `results` array. Each result contains
`featureId`, `checkId`, `status` and an `evidence` array of references.
Statuses are PASS, FAIL, BLOCKED or SKIPPED. PASS requires evidence references.
Other statuses require a reason and prevent a successful result.

The validator rejects stale bindings, duplicate or missing checks, unknown
results, self-review by the supplied identity and incomplete applicability
decisions. It validates records only. The caller must inspect the evidence,
confirm reviewer independence and enforce the result at the appropriate gate.
It does not execute tests, authenticate identities or replace the existing
mediated runtime.

Run the focused tests from the repository root with

```sh
node --test tests/factory/feature-map.test.mjs
```
