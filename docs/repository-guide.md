# Ostack repository guide

[Back to the README](../README.md)

A portable, human-directed workflow for getting coding agents from an ambiguous request to a reviewed candidate. Ostack supplies the instructions, role boundaries, skill routing and local checks. Your coding agent supplies the actual tools and model sessions.

**Start with [FACTORY.md](../FACTORY.md).** Open the workspace in your coding agent and describe the outcome you want. For substantial work, Lead investigates first, selects relevant expertise, proposes a bounded plan and requests decisions that need human authority.

## Navigation

Use the [installation guide](installation.md) for setup, [MCP discovery](mcp.md) for optional integrations, and [architecture](architecture.md) for component boundaries. The root [AGENTS.md](../AGENTS.md) supplies host-discovered instructions. [FACTORY.md](../FACTORY.md) remains at the root for portable entry and runtime compatibility. License and attribution details are in [LICENSE](../LICENSE) and [third-party notices](third-party-notices.md).

## Guided installation

Start with the [installation guide](installation.md). The standalone
`install-ostack.py` checks the host, prepares the checkout and guides global
OpenCode setup and optional MCP selection. Editable sources live in
`bootstrap/` and are bundled by `tools/build-bootstrap.py`.

## Install and get started

Use an existing Node.js 24+ installation and an authorized local copy of this repository. Run these commands from the repository root.

```powershell
node --version
npm test
node adapters/opencode/check.mjs
```

For an existing OpenCode installation, run the project-local checks and open the project.

```powershell
node adapters/opencode/check.mjs
opencode
```

The OpenCode configuration selects `factory-director` as the primary agent. The other seven Ostack agents are subagents. See the [OpenCode guide](../adapters/opencode/README.md) for host-specific capabilities and limits. Preflight checks configuration and discovery. It does not prove a model session, delegation or independent review ran.

Try this prompt in your coding agent.

> Read FACTORY.md. Investigate this project and help me build a distinctive website for an outdoor gear repair business. Ask only questions that materially affect the outcome. Propose directions and a bounded plan before implementation. Record the actual verification results.

OpenCode is the currently supported native integration. The [Codex guide](../adapters/codex/README.md), [Claude Code guide](../adapters/claude-code/README.md) and [generic adapter](../adapters/generic/README.md) are reference material for future qualification.

## How the team works

The human owns scope and acceptance. Lead coordinates assignments and evidence. Builder writes only approved paths. A fresh Verifier checks the exact candidate independently. Gardener proposes reusable guidance from verified evidence. Specialists are called only when their expertise answers a specific question.

| OpenCode agent | Responsibility |
| --- | --- |
| [Lead](../.opencode/agents/factory-director.md) · `factory-director` | Investigates, routes skills, plans work, coordinates decisions and presents the result. |
| [Builder](../.opencode/agents/factory-builder.md) · `factory-builder` | Implements the scoped assignment and returns revision-bound handover evidence. |
| [Verifier](../.opencode/agents/factory-verifier.md) · `factory-verifier` | Independently tests the candidate against original criteria. |
| [Gardener](../.opencode/agents/factory-gardener.md) · `factory-gardener` | Proposes evidence-backed improvements for human review. |
| [Research Engineer](../.opencode/agents/factory-research-engineer.md) | Investigates domain questions and records source quality and uncertainty. |
| [Design Engineer](../.opencode/agents/factory-design-engineer.md) | Proposes product-specific visual and interaction directions. |
| [Systems Architect](../.opencode/agents/factory-systems-architect.md) | Challenges boundaries, data models, invariants and technical trade-offs. |
| [Performance Engineer](../.opencode/agents/factory-performance-engineer.md) | Measures bottlenecks against a reproducible workload. |

The specialist agents are advisory. Their findings do not replace independent final verification. OpenCode tool permissions constrain configured tools, while host isolation and authenticated approvals require separate controls.

## Skills and automatic routing

A skill is a small procedure loaded when a task needs it. The canonical Markdown lives in `core/skills/`. OpenCode wrappers expose those procedures through its native skill interface. Lead selects relevant stages using observed task facts. A route suggests work and gates; it does not grant permission or launch a session.

```powershell
node adapters/opencode/routing.mjs creative --research --motion
node adapters/opencode/routing.mjs bug
node adapters/opencode/routing.mjs architecture --architectural-risk
node adapters/opencode/routing.mjs performance --no-implement
```

The [router](../adapters/opencode/routing.mjs) exposes supported task kinds and flags. The [Pstack catalog](../adapters/opencode/pstack-catalog.json) pins upstream sources and distinguishes conditional, manual and unsupported items. Use `--manual=<catalog-id>` only for an explicitly requested manual item. Local wrappers do not fetch upstream code at runtime.

### Core skill files

| File | What it does |
| --- | --- |
| [understand.md](../core/skills/understand.md) | Restate the outcome, identify assumptions and ask material questions. |
| [investigate.md](../core/skills/investigate.md) | Trace the real system, baseline and failure modes. |
| [plan.md](../core/skills/plan.md) | Define scope, acceptance, ownership, budgets and stopping conditions. |
| [design.md](../core/skills/design.md) | Develop and justify creative directions for substantial visual work. |
| [design-references.md](../core/skills/design-references.md) | Use authorized references with provenance when they inform design. |
| [critique.md](../core/skills/critique.md) | Review concepts or actual rendered work against the brief. |
| [build.md](../core/skills/build.md) | Implement the approved assignment within owned paths. |
| [verify.md](../core/skills/verify.md) | Independently check behavior and revision-bound evidence. |
| [garden.md](../core/skills/garden.md) | Propose validated lessons for human approval. |

### OpenCode skill wrappers

The [Core wrappers](../.opencode/skills/) map to the canonical procedures above. The eight Pstack wrappers provide additional conditional guidance, with source links and activation rules in the catalog.

[factory-understand](../.opencode/skills/factory-understand/SKILL.md) · [factory-investigate](../.opencode/skills/factory-investigate/SKILL.md) · [factory-plan](../.opencode/skills/factory-plan/SKILL.md) · [factory-design](../.opencode/skills/factory-design/SKILL.md) · [factory-design-references](../.opencode/skills/factory-design-references/SKILL.md) · [factory-critique](../.opencode/skills/factory-critique/SKILL.md) · [factory-build](../.opencode/skills/factory-build/SKILL.md) · [factory-verify](../.opencode/skills/factory-verify/SKILL.md) · [factory-garden](../.opencode/skills/factory-garden/SKILL.md)

| Wrapper | Purpose |
| --- | --- |
| [factory-pstack-discovery](../.opencode/skills/factory-pstack-discovery/SKILL.md) | Clarify outcomes and constraints. |
| [factory-pstack-orchestration](../.opencode/skills/factory-pstack-orchestration/SKILL.md) | Coordinate assignments and handovers. |
| [factory-pstack-design](../.opencode/skills/factory-pstack-design/SKILL.md) | Evaluate product-specific design choices. |
| [factory-pstack-engineering](../.opencode/skills/factory-pstack-engineering/SKILL.md) | Apply implementation and maintainability guidance. |
| [factory-pstack-architecture](../.opencode/skills/factory-pstack-architecture/SKILL.md) | Inspect boundaries and invariants. |
| [factory-pstack-performance](../.opencode/skills/factory-pstack-performance/SKILL.md) | Measure and compare bottlenecks. |
| [factory-pstack-verification](../.opencode/skills/factory-pstack-verification/SKILL.md) | Challenge evidence and checks. |
| [factory-pstack-learning](../.opencode/skills/factory-pstack-learning/SKILL.md) | Propose evidence-backed improvements. |

## Workflows

Workflows combine skills for a kind of task. The Director loads only the relevant procedure.

| File | What it does |
| --- | --- |
| [operation.md](../core/workflows/operation.md) | Coordinate scope, permissions, task ownership, evidence and acceptance. |
| [feature-development.md](../core/workflows/feature-development.md) | Plan and verify a vertical feature slice. |
| [bug-fixing.md](../core/workflows/bug-fixing.md) | Reproduce, isolate, repair and independently recheck a failure. |
| [refactoring.md](../core/workflows/refactoring.md) | Preserve behavior while improving structure. |
| [creative-development.md](../core/workflows/creative-development.md) | Discover, critique and approve a visual brief before building. |
| [verification-and-repair.md](../core/workflows/verification-and-repair.md) | Review the current revision, route confirmed defects and recheck repairs. |

## Domain references

These Markdown procedures provide detail when the task calls for it.

| File | What it does |
| --- | --- |
| [art-direction.md](../core/creative/art-direction.md) | Specify hierarchy, typography, composition and visual rationale. |
| [design-systems.md](../core/creative/design-systems.md) | Define reusable tokens and component states. |
| [interaction-design.md](../core/creative/interaction-design.md) | Map actions, feedback, errors and keyboard focus. |
| [motion-design.md](../core/creative/motion-design.md) | Use motion to explain state changes and respect reduced motion. |
| [responsive-design.md](../core/creative/responsive-design.md) | Reflow content for desktop, tablet and mobile. |
| [visual-review.md](../core/creative/visual-review.md) | Inspect actual renders and record actionable findings. |

| File | What it does |
| --- | --- |
| [architecture.md](../core/engineering/architecture.md) | Map boundaries, data flow, invariants and trade-offs. |
| [implementation.md](../core/engineering/implementation.md) | Write focused code with clear data flow and compatible contracts. |
| [debugging.md](../core/engineering/debugging.md) | Reproduce and reduce a failure before fixing its cause. |
| [maintainability.md](../core/engineering/maintainability.md) | Refactor locally while protecting behavior and compatibility. |
| [performance.md](../core/engineering/performance.md) | Measure a representative workload and compare the same workload after changes. |
| [security.md](../core/engineering/security.md) | Trace untrusted input and enforce authorization at trust boundaries. |
| [testing.md](../core/engineering/testing.md) | Map behavior to checks, including invalid states and boundaries. |

## Repository guide

| File or directory | How to use it |
| --- | --- |
| [AGENTS.md](../AGENTS.md) | Local operating instructions for agents working on this repository. |
| [FACTORY.md](../FACTORY.md) | Universal entry point and sequence of work. |
| [MCP discovery](mcp.md) | Optional integration discovery and permission boundaries. |
| [Constitution](../core/constitution.md) | Governing principles for decisions, evidence and human authority. |
| [Policy](../core/policies/baseline.json) | Machine-readable baseline operating rules. |
| [Record schema](../core/contracts/records.schema.json) | Shapes for portable records. |
| [Vocabulary](../core/knowledge/vocabulary.md) and [registry](../core/knowledge/registry.json) | Domain knowledge, applicability and review provenance. |
| [Portable roles](../core/roles/) | [Director](../core/roles/director.md), [Builder](../core/roles/builder.md), [Verifier](../core/roles/verifier.md), [Gardener](../core/roles/gardener.md) and [specialist selection](../core/roles/specialists.md). |
| [Adapters](../adapters/interface.md) | Interface between portable records and host capabilities. |
| [Delegation](../delegation/README.md) | Task graphs, ownership, readiness and handover contracts. |
| [Runtime](../runtime/README.md) | Local mediation of recorded transitions and revision checks. |
| [Templates](../templates/) | Starting records for briefs, task contracts, handovers and verification. |
| [Tests](../tests/) | Regression checks for contracts, routing and verification behavior. |

### Operator documentation

| File | What it does |
| --- | --- |
| [getting-started.md](../docs/getting-started.md) | First prompt and local setup. |
| [architecture.md](../docs/architecture.md) | Portable components and their responsibilities. |
| [operator-guide.md](../docs/operator-guide.md) | Scope, risk, budgets and acceptance decisions. |
| [runtime-adoption.md](../docs/runtime-adoption.md) | Host capabilities and historical check limitations. |
| [security-boundaries.md](../docs/security-boundaries.md) | What the local checker can and cannot enforce. |
| [delegation-review.md](../docs/delegation-review.md) | Role mapping and temporary specialties. |
| [engineering-principles.md](../docs/engineering-principles.md) | Pstack provenance and adapted engineering guidance. |
| [migration-map.md](../docs/migration-map.md) | How earlier paths map to the current layout. |
| [trusted-local-v1-operator.md](../docs/trusted-local-v1-operator.md) | Operating boundaries for the trusted-local scope. |
| [v1-architecture-decision.md](../docs/v1-architecture-decision.md) | Historical architecture decision and release limitations. |

### Working records

Each template is a starting point. Fill it from observed work and the actual human decision. A populated record alone does not grant authority.

| Template | When to use it |
| --- | --- |
| [Project brief](../templates/project-brief.md) | Record the objective, users, constraints and acceptance criteria. |
| [Creative brief](../templates/creative-brief.md) | Bind approved visual and interaction decisions to the brief digest. |
| [Task contract](../templates/task-contract.md) | Specify assignment, owned paths, dependencies and checks. |
| [Handover](../templates/handover.md) | Return the candidate revision, changed paths and evidence. |
| [Verification report](../templates/verification-report.md) | Record independent checks and findings against the candidate revision. |
| [Acceptance record](../templates/acceptance-record.md) | Record the human's decision and the scope it covers. |

### Host entry points

The [OpenCode factory command](../.opencode/commands/factory.md) starts or continues work with Lead. The [adapter interface](../adapters/interface.md) defines how hosts map portable records. The [V0.3 adapter contract](../adapters/v03/README.md) describes normalized envelopes and their limitations. Host guides cover [Codex](../adapters/codex/README.md), [OpenCode](../adapters/opencode/README.md), [Claude Code](../adapters/claude-code/README.md) and [generic use](../adapters/generic/README.md).

## Verification and boundaries

Run `npm test` from the repository root. Use the adapter preflights for local configuration checks, then verify actual native delegation and the running product where required. A changed candidate needs a fresh revision-bound review. Missing checks remain skipped or blocked.

The local checker validates the records and transitions it mediates. It does not confine shell access, authenticate agents or provide production isolation. Human approval and release remain separate decisions. Historical observations may be absent from a clean distribution; do not treat an unavailable archive as fresh evidence.

## Pstack inspiration

The engineering guidance draws on [Lauren Tan's pstack](https://github.com/cursor/plugins/tree/main/pstack). See [engineering principles](../docs/engineering-principles.md) and the [pinned catalog](../adapters/opencode/pstack-catalog.json) for provenance. Consult the upstream [license](https://github.com/cursor/plugins/blob/main/pstack/LICENSE) for upstream material. Adaptations are maintained locally and selected by task needs.

