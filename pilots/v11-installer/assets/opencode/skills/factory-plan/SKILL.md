---
name: factory-plan
description: Software Factory wrapper for the canonical plan skill. Define a bounded task map, exclusive paths, checks and stop conditions.
---
# factory-plan

Thin project-local wrapper. The canonical procedure is `core/skills/plan.md`; read and follow it. The Universal Core stays canonical and this file only adds Software Factory routing and priorities.

## Load with this skill
- `core/skills/plan.md`
- `core/workflows/operation.md`, `delegation/README.md`
- `core/engineering/architecture.md`, `core/engineering/testing.md` as relevant
- `docs/engineering-principles.md` for provenance

## Priorities to apply
- Restate the outcome and acceptance criteria, then choose risk, profile and execution mode.
- Partition work by dependencies and exclusive write paths; one writer per overlapping path, with no cycles or missing prerequisites.
- Shift checks left: define behavior and boundary checks with each task, not at the end; include invalid transitions and denied cases.
- Prefer deterministic verification and a testable structural constraint over reminders.
- Plan preventive checks for known failure patterns and define rollback and stop conditions.
- Validate a portable delegation plan with `delegation/contract.mjs` where applicable; never invent dispatch.

## Output
Versioned task map with owner, specialty, dependencies, exclusive paths, tools, criteria, checks, budget, repair limit and stop conditions.
