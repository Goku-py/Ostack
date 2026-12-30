# Factory record checker

The run paths below are examples. Create the approved task, product and ledger first. They are not included in the package.

Run from the workspace root with Node.js 24 or newer. Commands use project-relative paths and forward slashes. There is no installer. Do not execute a product merely to inspect records.

```powershell
node --test tests/engine/*.test.mjs
node tools/factory.mjs validate task .factory/runs/example/task.json
node tools/factory.mjs revision pilots/example
node tools/factory.mjs history .factory/runs/example/events.jsonl
node tools/factory.mjs audit .factory/runs/example/events.jsonl pilots/example
```

Validation and history are narrower than an audit. A successful audit means the recorded status can be reconstructed and the hashes checked against disk. **Inspect the returned status.** A blocked run can have intact evidence. Auditing does not rerun a test or inspect a screenshot. Use the project verification harness and an independent reviewer for those decisions.

## Operating a new run

Use a fresh directory under `.factory/runs/`. One Director owns its JSONL ledger. Reserve the product path under `pilots/` and finish accepting the task before editing it. Preserve the input task as `task.json` beside the ledger. A task may declare several paths for planning, but the live gate currently requires a single product root.

The example below shows the Director's calls. Each step is separate in practice. Record authorization only when the actual human decision covers the exact task. An independent reviewer must receive the original requirements and inspect the same revision. Use a different evidence file for each attempt. Never reinterpret an earlier attempt as a passing result.

```js
import { append, authorize, evidence, revision } from './tools/engine.mjs'

const log = '.factory/runs/example/events.jsonl'
const emit = event => append(log, event, task.paths[0])
const proposed = emit({type:'PROPOSED', task})
emit({type:'APPROVED', actor:task.approver, contract:proposed.contract, source:humanDecisionRef})

const assignment = {actor:task.owner, paths:task.paths, tools:task.tools}
authorize(task, assignment, otherActivePaths)
emit({type:'BUILDING', ...assignment})
// Dispatch separately, then inspect the actual handoff and changes.
const rev = revision(task.paths[0])
emit({type:'CHECKING', actor:task.owner, revision:rev, changed, summary, issues})
const checks = emit({type:'CHECKED', revision:rev,
  results:[evidence('functional', observedStatus, checkReport)]})
if (checks.status === 'CHECKED') {
  emit({type:'VERIFYING', actor:reviewer, mode:'fresh', source:dispatchRef, revision:rev})
  const verified = emit({type:'VERIFIED', actor:reviewer, revision:rev, results:reviewResults})
  if (verified.status === 'VERIFIED') emit({type:'READY_FOR_REVIEW', revision:rev})
}
```

Variables such as `task`, `humanDecisionRef`, `otherActivePaths` and `reviewResults` come from real records or authorized observations. The CLI equivalent for one event is `node tools/factory.mjs append .factory/runs/example/events.jsonl event.json pilots/example`. The event file contains the object passed to `emit`. Never append synthetic events to the retained pilot runs.

- `CHECKED` and `VERIFIED` are transient checkpoints. Every check is mandatory at verification. The development check may cover a subset. A failure returns `REPAIR_REQUIRED` or `BLOCKED` on exhaustion. A repair starts with a new `BUILDING` event. Mandatory skips and unavailable checks block progression.
- For human fallback, send `VERIFYING` with `mode: 'human'`, the human approver as actor and a real decision reference. Without independent review send `{type:'BLOCKED',reason}`. To stop, send `{type:'STOP',reason}`. Stop blocks new ledger actions. The adapter must separately interrupt any running work.
- `ACCEPTED` requires the contract digest, current revision, human actor and a separate acceptance source. The factory has no release operation. Record `OBSERVED` with a summary and `LEARNING_COMPLETE` with a proposed learning record or a reason for no proposal. Nothing activates a proposal.
- `capability(record, true)` requires available, technically enforced capability. Call it in preflight for every required boundary. The Director supplies reservations to `authorize` and must separately check required capabilities. No scheduler or global reservation service is running.

## Trust and reproducibility

The actual checker accepts only the schema subset in [records.schema.json](../core/contracts/records.schema.json), using a named definition. Unknown object fields are rejected. The policy and checker fingerprint covers the policy, schema, engine and support module bytes. The first event includes a policy snapshot. Replaying under different checker bytes is refused. A task fingerprint uses SHA-256 over compact JSON in insertion order. Keep property order unchanged. Product fingerprints hash compact JSON of sorted pairs of relative filename and raw-file SHA-256. Use the same bytes, including line endings.

`read` replays the event chain under the current checker with path checks. `audit` also recalculates every referenced evidence file, the current product fingerprint and a sibling task snapshot if present. Stored status does not confer permission on a changed product. Retain any trusted final head digest separately if detecting truncation matters. A user with write access could replace an entire chain, replace the checker or remove a valid tail. This single-writer design has no concurrency lock or cryptographic actor authentication.

The checker validates declared tool labels, assignment and changed paths. It cannot intercept shell commands, enforce physical write boundaries, authenticate agent identities or certify the truth of an evidence file. A human or trusted adapter must check these independently, including the expected execution count, observed results, originating session and any out-of-scope changes. The secret pattern check is deliberately narrow. Keep sensitive inputs and screenshots out of the ledger. Links, ambiguous paths and hard-linked files are rejected conservatively, but path checks cannot eliminate filesystem races or cover every device-specific reparse behavior.

Elapsed time checks apply to the interval from the first recorded build through readiness. They do not measure imported historical execution or interrupt processes. Explicit token caps or additional spending authorizations are unsupported and block the build. `tokens:null` means no hard token cap. `spend:0` permits no additional spending operations, with no claim about provider charges. Only scoped, low or moderate risk fixtures are allowed. Escalation means a recorded reason and a human decision on a new proposal.
