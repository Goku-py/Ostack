# OpenCode adoption

Status: normalizer and project-local preflight implemented; native fixture remains STOP/BLOCKED and is not qualified (see `evidence/observations/opencode-native-20261229-01/builder/handover-stop.json` from the repository root). Start with [FACTORY.md](../../FACTORY.md). Discover the installed runtime's CLI, native agents and current permissions. Map Director, Builder and Verifier to task-specific native contexts where supported; require independent human verification when a fresh context is unavailable.

Record actual session and task provenance. The [normalizer](normalize.mjs) checks supplied OpenCode envelopes and uses the neutral V0.3 handover and transition validators. It does not launch a runtime or attest identities. Supply approved context independently to normalizeHandover. Use the [mediated entry](../../runtime/README.md) for graph and ledger checks.

Distinguish advertised, observed, procedural, enforced and unsupported capabilities. An envelope cannot establish technical enforcement. Record unavailable operations and use the [generic fallback](../generic/README.md). Do not change global configuration.

For substantial visual work, use the conditional [design-reference skill](../../core/skills/design-references.md) with authorized references and actual rendered review when tools permit. Factory agent browser permissions currently deny browsing; mark mandatory rendered criteria BLOCKED/SKIPPED and arrange human visual review. For optional [MCP discovery](../../docs/mcp.md), OpenCode 2.6.7 `opencode mcp list` was run read-only and returned `No MCP servers configured` in this checkout; the factory Director's shell allowlist does **not** include this command, so use an already observed host capability or mark discovery unavailable if denied. Never install/configure an MCP without explicit approval; follow current installed harness documentation for any separately approved project-local configuration. Tool-layer permissions do not provide host or network isolation.

For portable skill routing, load the matching actory-<skill> wrapper with the native skill tool. Read the canonical Core skill directly when the wrapper or tool is unavailable and record the limitation.

## Windows local preflight

From the package root, use an existing Node.js 24+ installation and an already
installed OpenCode CLI.

    node --test adapters/opencode/check.test.mjs adapters/opencode/team.test.mjs adapters/opencode/routing.test.mjs
    node adapters/opencode/check.mjs

The first command checks local configuration and normalization without launching
OpenCode. The second discovers installed agents and reports failure if the CLI
is unavailable. Neither qualifies native execution. Historical artifact checks
are optional and require the authorized archive. See
[historical checks](../../docs/runtime-adoption.md).

## Native team

The project `opencode.json` config selects **Lead** (`factory-director`) as
the default primary agent. The other seven are subagents; stable IDs are the
names used by native tasks and the existing `/factory` command.

| Agent ID | Responsibility |
| --- | --- |
| `factory-director` | Lead: discovery, scope, routing, shared decisions, delegation and acceptance handback. |
| `factory-builder` | Single scoped product writer, implementation and repair, candidate handover. |
| `factory-verifier` | Fresh independent verification of the original criteria and exact revision. |
| `factory-gardener` | Evidence-backed prevention or design-library proposal; no permanent changes without approval. |
| `factory-research-engineer` | Domain and reference research, evidence quality, assumptions and alternatives. |
| `factory-design-engineer` | Product-specific creative concepts, UX, design systems, motion and art direction. |
| `factory-systems-architect` | Domain modeling, boundaries, technical alternatives, failure modes and tradeoffs. |
| `factory-performance-engineer` | Reproducible measurement, bottleneck analysis and performance recommendations. |

Specialists map to the existing portable `verifier` role but are advisory,
not final reviewers. Each can write only its own specialist evidence under
`evidence/observations/<run>/verifier/<specialist>/` at the configured tool
layer. They have no product write or delegation permission. The Lead records
real child session IDs, shares findings and dissent between relevant stages,
and resolves disagreements through evidence or escalates a material unresolved
decision to the human. The final Verifier remains independent of the Builder.
Configured paths are not OS isolation or authenticated session identity.

## Automatic skill routing

[Pstack catalog](pstack-catalog.json) pins the upstream SKILL.md and agent
sources, records each adaptation and states whether automatic routing, manual
request or unsupported reference-only use applies. Local native wrappers
provide reviewed OpenCode-compatible guidance; use the exact upstream links as
provenance, not instructions to download or execute untrusted code. The nine existing Core wrappers remain available alongside the eight new Pstack
wrappers (17 native wrappers in total).

The Lead classifies work using observed task facts and runs the local
[router](routing.mjs) from the Factory root, for example:

    node adapters/opencode/routing.mjs creative --research --motion
    node adapters/opencode/routing.mjs bug
    node adapters/opencode/routing.mjs architecture --architectural-risk
    node adapters/opencode/routing.mjs performance --no-implement

The CLI supports the enumerated kinds and optional flags in `TASK_KINDS` and
`ROUTE_FLAGS`, and `--manual=<catalog-id>` for explicitly requested manual
skills. The same deterministic route is available as `routeTask({kind, ...flags})`
in JavaScript. Each stage names an eligible native agent, skills and selected
Pstack items plus a required gate. Load only the stage's selected native
wrappers; if unavailable, read their reviewed local SKILL.md and record the
fallback. A route is a recommendation, not a dispatch, approval, permission
grant or model-session budget. Existing mandatory creative approval, delegation,
revision, independent review and repair gates remain in force.

## Advisory and final-verification record checks

The Lead writes a `team-records.json` file using the native editor under the
current run's Director evidence directory. An advisory item has the form
`{context, envelope}`, where context is constructed from the observed dispatch
and the envelope is supplied by the specialist. For example:

```json
{
  "records": [
    {
      "context": {
        "taskId": "research",
        "actor": "research-1",
        "nativeAgentId": "factory-research-engineer",
        "role": "verifier"
      },
      "envelope": {
        "runtime": "opencode",
        "mode": "native",
        "advisory": {
          "taskId": "research",
          "actor": "research-1",
          "agentId": "factory-research-engineer",
          "decision": "ADVISORY",
          "findings": ["Example observed finding"],
          "recommendation": "Example recommendation",
          "evidence": ["Example evidence reference"],
          "limitations": ["Example limitation"]
        }
      }
    }
  ]
}
```

From the Director evidence directory, using a shell working-directory parameter
rather than constructing a shell pipeline, run the exact permitted command:

    node ../../../../adapters/opencode/validate-advisory.mjs

An ADVISORY report needs at least one finding and evidence reference; a BLOCKED
report may lack evidence but must document a limitation. The CLI reads only
the fixed local record path, refuses invalid context or report shape, returns a nonzero exit code on rejection, and cannot authenticate the
supplied record. A final-verification item uses context
`{ "nativeAgentId": "factory-verifier", "role": "verifier" }` and the existing
revision-bound decision envelope containing `from: "VERIFYING"`,
`to: "VERIFIED"`, and the exact matching `revision` and `verifiedRevision`.
A specialist assignment cannot normalize a final verification decision.
Passing record validation does not establish independent context, actual
criteria results, real candidate state or human approval; the original fresh
Verifier report and checks remain mandatory.

## Qualification scope

Run static tests without launching OpenCode:

    node --test adapters/opencode/check.test.mjs adapters/opencode/team.test.mjs adapters/opencode/routing.test.mjs

Preflight additionally checks the installed CLI's native agent discovery,
static role permissions, root default-agent configuration and local wrappers:

    node adapters/opencode/check.mjs

Preflight checks configured default selection, not the live selector UI.
Native skill invocation, effective agent selection, actual delegation and
rendered review require a separate live OpenCode run. In particular, an absent
OpenCode executable means native preflight is unavailable; local static tests
are not proof of native execution.
