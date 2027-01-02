# Five-layer factory

Ostack uses a portable workflow for preparing, building, reviewing and integrating changes. The five layers below connect the reference design to the existing Ostack roles. The local additions are optional and do not install tools, start background jobs or change repository permissions.

| Layer | Ostack procedure | Evidence or limit |
|---|---|---|
| Rules | Reuse approved design principles, goals and research methods through [project context](../core/skills/project-context.md). Interview the owner when important decisions are missing. | The templates begin as proposals. Only the owner can approve permanent guidance. |
| Orchestrate | The Director collects the request and relevant project evidence, then prepares a task with scope, dependencies, ownership, checks and stop conditions. Follow [orchestration](../core/workflows/operation.md). | Dispatch only with actual host capabilities. A written role does not create an agent. |
| Build | Give one Builder each overlapping path. Use the approved acceptance criteria and exercise the running product where applicable. | Capture commands, revision and results. For visual changes, inspect before and after renders and the relevant interactions. |
| Review | A fresh Verifier checks the exact revision. The optional [review planner](../tools/review-sweep.mjs) sorts a local snapshot into next actions. | The planner does not fetch PRs, authenticate reviewers or run CI. Missing, stale or sensitive evidence cannot qualify a change for the landing queue. |
| Ship | The [batch simulator](../core/integration/batch.mjs) checks up to three proposals together, splits failures and rechecks against the accepted snapshot. | This is an in-memory simulation. It cannot merge or deploy. Real landing needs protected branches, trusted CI and human authority for sensitive changes. |

## Run the local checks

From the source checkout, run `npm test` for the local test suite. Run `node benchmarks/five-layer.mjs` for three synthetic workloads covering dispatch, review and batch integration. The dispatcher benchmark measures local callbacks, including a 200-wide fixture. It does not launch coding agents or measure model cost.

Run `node tools/review-sweep.mjs <snapshot.json>` to plan a review sweep using a JSON snapshot supplied by an authorized operator. See [review snapshot format](review-sweep.md). The command prints decisions and never edits the snapshot or a PR.

The [host dispatcher](host-dispatch.md) executes approved task dependencies through host-supplied callbacks. It requires a real host adapter and independent handover validation before it can run actual coding agents.

These additions are available in the source checkout. The version-pinned V1.1 installer candidate is unchanged and does not install them globally.

Use `simulateBatchQueue(base, candidates, verify, { batchSize: 3 })` from `core/integration/batch.mjs` for local integration experiments. A candidate uses the existing [queue format](../core/integration/queue.mjs). Every candidate names the original base revision and its file preimages. The synchronous verifier must return `PASS` and the exact revision it checked. Its source and independence are the caller's responsibility. A failed batch is split in input order, so later changes are checked against any earlier accepted changes.

## Overnight operation

Start with a bounded manual run. Choose a host scheduler only after confirming its access, cost, retry budget and logging. A 30-minute review interval is an example. Use the host's existing scheduler to collect authorized PR state and run the planner. Route findings to the owner and inspect the current head again before acting. The planner creates no schedule and has no credentials.

Keep merge authority in protected repository controls. Require the final combined revision to pass trusted checks on the operating systems that the product supports. A merge queue must recheck changes when the target branch advances. Set a rollback owner and halt on missing evidence or exhausted retries. No local simulator establishes a real merge, a security boundary or production readiness.

## Evaluate the result

Record elapsed time, cost, successful tasks, escaped defects and reversions against a comparable baseline. Track peak concurrency separately from total sessions. The reference post reports thousands of commits and agents, but those figures do not establish a quality improvement for this project. Test a small representative workload before increasing concurrency.

The supplied figures describe reported activity. A weekly count of started agents cannot establish simultaneous concurrency. The reported reduction from 22 minutes 18 seconds to 2 minutes 38 seconds is about 8.5 times faster for that particular repeat run. Its workload and cache conditions are not established here.

When a failure recurs, use the [Gardener](../core/roles/gardener.md) to propose one prevention. Test it on a failing and a valid case. Keep or retire guidance through the owner's review process. The [reference map](factory-reference-map.md) lists the tools mentioned in the supplied design and their intended uses.

See the [local validation report](five-layer-validation.md) for the tested scope and limitations.
