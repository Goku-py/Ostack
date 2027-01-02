# Portable delegation

The Director creates task assignments. The host runs native agents when supported. This module validates supplied records and returns ready task IDs. It does not spawn processes, authenticate actors, reserve files, enforce permissions, measure elapsed time, or intercept shell commands.

The optional [host dispatcher](../docs/host-dispatch.md) coordinates host-supplied callbacks and validates handovers. Concurrency, dispatch and time limits are optional. Omit them or use null to leave them uncapped by the factory. The host retains responsibility for actual execution and permissions.

## Use

Import `validateDispatchPlan(plan, approved)` and `readyTasks(plan, approved, running)` from `contract.mjs`. Establish `approved` from the actual human-approved scope and observed host capabilities. The record contains `director`, `writeRoots`, `tools`, `roleTools` keyed by builder/verifier/gardener, `maxConcurrent` and `maxDispatches`. Role tool labels must correspond to real host restrictions where available.

Each task has `id`, unique `actor`, `role`, free-text `specialty`, `objective`, `dependsOn`, `writePaths`, `tools`, `criteria` and optional positive `seconds`. Supply `completed` only after validating actual handovers and evidence. See [example](example.json). The example is illustrative and grants no authority.

Before dispatch, validate scope, check live permissions and reserve paths in the host. Use the returned ready IDs, spawn through the host, and record real session IDs. Track total attempts, time, cancellation and remaining budget across plans. The validator counts tasks in one plan and trusts the caller's running and completed lists. It conservatively rejects overlapping write paths even for dependent tasks. Consolidate ownership or use separate approved plans for sequential edits.

After each handover validate scope, revision and evidence through the existing workflow. A distinct fresh Verifier checks the integrated candidate. If native delegation is unavailable, use only an authorized sequential fallback and require independent human review when fresh review is unavailable. Stop when mandatory controls cannot be demonstrated.

Run `node --test delegation/contract.test.mjs` from the factory root. These checks validate records, not host execution. The existing mediated ledger entry remains separate and the new validator is not automatically invoked by it.
