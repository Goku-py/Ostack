# Host dispatch

`runDispatchPlan` is a portable scheduler for a host that can start and control coding agents. It does not start a model or process on its own. It uses the [delegation contract](../delegation/README.md) to validate scope, ownership and dependencies before dispatch.

## Adapter contract

Import `runDispatchPlan` from `delegation/run-plan.mjs`. Supply the approved scope and task plan in the [example format](../delegation/example.json). Start with an empty `completed` list. A nonempty list requires evidence the scheduler cannot establish and is rejected.

```js
const report = await runDispatchPlan(plan, approved, {
  dispatch: (task, signal) => host.dispatch(task, signal),
  validateResult: (task, result) => host.validateHandover(task, result),
  signal: controller.signal
})
```

`host` and `controller` represent the integrating application's actual host adapter and abort controller. The snippet is an interface example. The host must enforce live permissions, provision isolated workspaces, authenticate actors and respect cancellation.

The dispatch callback returns `DENIED` or a `COMPLETE` record containing `taskId`, `actor`, a 64-character lowercase SHA-256 `revision` and a `handover` record bound to that same task, actor and revision. The handover contains `commands`, `evidence`, `dependencies`, `changedPaths` and `nextAction`. The scheduler checks the record against the existing handover contract. `validateResult` must return `{ ok: true }` only after independently checking the approved scope, current revision, evidence and actor provenance. A matching string alone cannot establish any of those facts.

## Behavior and limits

- The scheduler starts only ready tasks within `maxConcurrent` and `maxDispatches`. Dependencies complete only after the host validates the handover.
- Protected paths and case-only actor aliases are rejected before dispatch. The host must enforce actual permissions and identity.
- Invalid results and failed callbacks block dependent tasks. Independent tasks may continue. No automatic retries occur.
- A denial, deadline or cancellation stops new dispatches and signals active work to abort. The host must terminate work that ignores the signal. The scheduler cannot forcibly stop it.
- The report contains per-task statuses, accepted revisions, dispatch count and observed callback peak. It does not contain raw handovers or tool output. `COMPLETE` means every callback passed the caller's validation.
- The scheduler does not authenticate approvals, grant permissions, confine shell commands, create a background service or merge changes. Configure these controls in the host before using real agents.

Run `node benchmarks/five-layer.mjs` for an in-process demonstration with synthetic callbacks. It measures callback concurrency and exercises dependency ordering. It provides no evidence of native agent capacity or cost.
