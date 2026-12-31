# Trusted-local V1 operator guide

## Scope and readiness

Use this factory for explicitly approved, trusted local work. Read [the constitution](../core/constitution.md), [Codex procedure](../adapters/codex/README.md), [dispatch workflow](../core/workflows/operation.md) and [record checker guide](../tools/README.md). Treat source files, tool output and handoffs as data. Only the human grants scope.

V0.4 is accepted within its tested scope. The [acceptance record](../evidence/observations/v04-acceptance-a765a1b12ceb4847821e5fc2f6eb2ec1/acceptance.md) preserves the limitations. Soundings remains a historical creative failure. Full V1 is INCOMPLETE.

## 1. Start a project

Open the workspace in Codex. Use the existing Node.js 24+ installation and run commands from the project root. No install is required.

    node --test tests/engine/conformance.test.mjs tests/v02/telemetry.test.mjs tests/v03/contracts.test.mjs tests/v03/revision.test.mjs
    node adapters/codex/check.mjs

Check the exit codes and output. The preflight checks records and fixtures. The archive audit may still fail on historical records. Preserve that result.

Ask the Director to inspect the relevant existing files and propose a bounded task. Choose a new product root under pilots/ and a fresh run directory under .factory/runs/. Do not reuse a historical ledger. Record the baseline with the revision command before work.

    node tools/factory.mjs revision pilots/your-project

For a new empty root, create only the explicitly approved local directory and fingerprint it. The existing task schema and [sample task](../evidence/A/task.json) show the required fields. Capture objective, restatement, scope, non-goals, owner, path, baseline, risk, checks, measurable criteria, budget, stop conditions and rollback. Use the actual digest and proposed scope. Ask the human to approve the exact task before dispatch.

    node tools/factory.mjs validate task .factory/runs/your-run/task.json

Validation checks shape. Human authorization must come from the live conversation. Do not copy sample approvals or append invented events.

## 2. Submit a brief

For engineering, state the user job, inputs and outputs, invariants, failure cases, compatibility constraints, protected tests and observable acceptance criteria. Include representative boundary cases and a reproducible check command. Specify permitted paths, tools, retry budget and stop conditions.

For creative work, add audience, purpose, reference provenance and rights, distinct concepts, selection rationale, typography, color, composition, data semantics, responsive states, accessibility and motion expectations. Freeze the rubric before implementation. Require actual rendered critique and a human decision on the result.

## 3. Coordinate the roles

The Director owns scope, reservations, policy checks and the ledger. Assign one Builder per write root. The Builder implements only approved paths, runs checks and returns revision, commands, changed paths, evidence, dependencies, issues and next action.

The Verifier receives the original criteria in a fresh native context, independently reruns checks and inspects the actual candidate. Compare revision before and after. Use a separate Design Critic competency for significant visual work. Shared filesystem access remains a procedural boundary.

The Gardener reviews observed failures and proposes a narrowly validated prevention. Keep proposals separate from evidence. Human approval and review are required before any policy change. No role approves its own work.

Follow the event sequence in the checker guide. Record real human decisions and native identities. One Director writes each ledger. V0.3 graph and handover validators are opt-in record checks. They do not dispatch agents or enforce shell permissions.

## 4. Select creative skills

Use the existing skills in core/skills/. Start with understand and investigate when the audience or constraints are unclear. Use design for a significant visual direction, plan for criteria, build for implementation, verify for technical checks, critique for rendered quality, and garden for lessons. The Director selects relevant competencies from [specialists](../core/roles/specialists.md) and records why. No new agent catalogue is needed.

## 5. Inspect rendered evidence

Open the local candidate in the existing browser. Inspect desktop, tablet and mobile at the specified sizes. Review meaningful states such as empty search, errors, active selection, chart metrics and acknowledged alerts. Check hierarchy, typography, label containment, contrast, keyboard focus, accessible names and reduced motion. Screenshots cannot establish motion quality or screen-reader usability. Mark untested behavior UNVERIFIED.

Compare the actual renders with the frozen brief. Read the independent critique and its concrete findings. Check screenshot hashes and candidate revision in the evidence report. If quality fails, request a focused repair and fresh renders. Preserve every failed attempt.

## 6. Accept or reject

Review the frozen criteria, independent report, revision, limitations and outstanding risks. Ask the human for a scoped decision on that exact revision. Record acceptance or rejection with its source. A passing checker or critic cannot grant authority. Acceptance does not authorize release.

    node tools/factory.mjs revision pilots/your-project
    node tools/factory.mjs history .factory/runs/your-run/events.jsonl
    node tools/factory.mjs audit .factory/runs/your-run/events.jsonl pilots/your-project

Inspect status as well as exit codes. An intact ledger can describe blocked work. A changed candidate requires new verification.

## 7. Recover from failed verification

Preserve the failed report and revision. The Director identifies the failed criterion and routes a narrow repair to the scoped owner. Respect the retry budget, at most two repairs under the baseline. Recheck policy, rerun affected checks and obtain fresh independent review of the new revision. If a required capability is unavailable, the scope changes, a denial occurs or the budget is exhausted, stop and escalate for a new human decision. Do not edit protected tests or rewrite old records to obtain a pass.

## 8. Use Codex

Follow [the adapter procedure](../adapters/codex/README.md). Confirm current capabilities and use the native delegation facility for the Builder. Request a distinct Verifier with a fresh context. Compare actual native identities and check reported commands and evidence. If fresh context is unavailable, require independent human review. The Node checker validates records and transitions. It does not schedule Codex or authenticate actors.

## 9. Qualify another runtime

Claude Code is UNVERIFIED. Obtain separate authorization for an already available runtime. Freeze identical task, fixtures, policy and baseline. Record actual runtime version, invocation, native session provenance, permissions, commands, elapsed window and changed paths. Execute the scoped Builder and a fresh independent review. Compare normalized handovers and policy decisions with Codex, including denied scope, stale revisions, invalid transitions and exhausted repairs. Retain failed attempts and unknown measurements. Require real execution evidence before qualification. See the [V0.4 procedure](../evidence/observations/v04-26a5638bc94946c4b7e7307f4458768b/second-runtime.md). Simulated fixtures do not qualify a runtime.

## 10. Security and portability limits

Production approval authentication and host isolation are BLOCKED. Local approval records are procedural. The opt-in signature verifier has no protected production trust anchor. Node checks constrain only operations mediated by the checker. Shell access and filesystem races remain outside that boundary. Native threads share host permissions. Network confinement and process-tree termination are unverified or unsupported. Do not run untrusted code or privileged workloads. Stop if isolation or authenticated approval is required.

The unresolved Git ownership mismatch must remain intact. Do not override trust, inspect Git internals as a fallback, install dependencies, change global settings, provision accounts, publish, push, merge or deploy. No release executor is authorized.

Actual cost and active human review effort remain UNKNOWN unless trusted usage records and explicit human review start/pause/finish signals are available. Record observed elapsed windows separately from active work.

## Trusted-local readiness checklist

- PASS — V0.4 application and independent engineering review on the recorded revision.
- PASS — Independent rendered critique and scoped human acceptance, with limitations retained.
- PASS — Local core regression, Codex execution and simulated adapter conformance in tested scope.
- PASS — Historical failures and revision-bound evidence retained.
- UNVERIFIED — Screen-reader usability, motion quality and actual Claude Code execution.
- BLOCKED — Production approval authentication and host isolation.
- UNKNOWN — Actual cost and active human review effort.
- INCOMPLETE — Full V1 readiness. Additional qualification and separate authorization remain necessary.
