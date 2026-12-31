# Architecture decision — trusted-local boundary and V1 blockers

Status: V0.5 accepted within demonstrated trusted-local scope. Full V1 INCOMPLETE. Architecture freeze for review, with no new execution authorization.

Decision source and candidate identifiers are recorded in the [scoped acceptance](../evidence/observations/v05-acceptance-f881c5a9b89b4680b435b7b5a4111436/acceptance.md). The [independent report](../evidence/observations/v05-verify-09a9e828dce246b9837f65d039d0ec11/report.md) binds the final checker and records the limits. Voltar remains frozen.

## Entry points and authority

| Entry point | Boundary |
|---|---|
| tools/factory.mjs append → tools/engine.mjs append | Validates event transitions, approved scope and declared assignment. Checks baseline at initial BUILDING, live revision and prior evidence at CHECKING, CHECKED, VERIFYING and VERIFIED. READY_FOR_REVIEW and ACCEPTED check live revision and evidence. Single product root at live boundaries. |
| CLI validate / revision | Record shape or file fingerprint only. Neither authorizes execution. |
| CLI history / engine read, step, replay | Reconstruct or validate supplied records. No live product check on replay. Do not use alone as readiness evidence. |
| CLI audit / engine audit | Replays and checks current product and evidence. Does not rerun tests or authenticate actors. |
| core/v03 contracts and adapters/v03 | Opt-in graph, handover and decision validation. Their results are not automatically enforced by append. |
| Direct shell, editor, native agent tools | Can bypass the checker. No OS confinement or automatic interception. |

The supported trusted-local workflow routes decisions through append and audit, with the Director checking live human scope, native identities, exclusive ownership and actual tool results. This is an operating procedure. Existing interfaces cannot technically confine all execution to the checker. A caller can supply false actor labels or capability declarations. There is no global reservation lock or race-free filesystem boundary. Stop workloads that require enforced isolation or authenticated authority.

## Protected changes requiring separate approval

Mandatory V0.3 graph integration would require a reviewed change to the checker integration and its protected import restriction in tests/engine/conformance.test.mjs (N28), or an explicitly reviewed alternative that satisfies that restriction. Do not evade it through dynamic imports. Changes to protected tests, schema, policy or authority rules need separate authorization and independent review. Technical confinement and production approval authentication require external protected provisioning and negative tests under an independently qualified boundary. None is authorized here.

## Historical identity

Each ledger row retains its policy fingerprint and hash chain. The first row includes the policy snapshot. The fingerprint covers the policy, schema, engine and support bytes. It does not by itself preserve executable checker bytes or authenticate the author. The current checker refuses a different fingerprint. Retain original ledgers and evidence unchanged. Replay requires a separately trusted, matching original checker and its dependencies if available, or an explicitly reviewed compatibility procedure that preserves original identity and clearly labels any new assessment. Availability of matching historical checker bytes is UNVERIFIED. Never rewrite fingerprints or claim missing evidence ran.

## Full V1 blocker register

| Requirement | Status | Required evidence or decision |
|---|---|---|
| Trusted-local mediated checks | PASS within tested scope | Keep scope procedural and recheck final revisions. |
| Mandatory graph integration | PARTIAL | Separately approve protected integration if required for mandatory enforcement. |
| Actual second runtime | UNVERIFIED | Authorized real Claude Code run on identical fixtures, native provenance, equivalent decisions and fresh independent review. |
| Production approval authentication | BLOCKED | Independently provision human-controlled signing and protected trust/replay state; test forgery, replay and scope. |
| Host and network isolation | BLOCKED | Independently provision and demonstrate OS/runtime confinement, denied access and stop behavior. |
| Historical replay compatibility | BLOCKED | Decide whether to retain a trusted matching checker or approve a separate compatibility assessment. Original archive audit remains FAIL. |
| Creative Intelligence | PASS within tested scope | Preserve rendered critiques and Soundings FAIL. Broader repeatability UNVERIFIED. |
| Governed learning | DOCUMENTARY | Proposal validated against recorded examples. Permanent adoption requires human approval. |
| Cost and active human review | UNKNOWN | Trusted usage records and explicit human review intervals needed for actual values. |

Full V1 remains INCOMPLETE until mandatory criteria pass. No release, installation, provisioning, deployment or new qualification milestone is authorized. Freeze the accepted candidate and preserve failed results for review.
