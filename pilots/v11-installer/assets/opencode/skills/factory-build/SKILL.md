---
name: factory-build
description: Software Factory wrapper for the canonical build skill. Implement the smallest coherent change inside assigned paths and hand over real evidence.
---
# factory-build

Thin project-local wrapper. The canonical procedure is `core/skills/build.md`; read and follow it. The Universal Core stays canonical and this file only adds Software Factory routing and priorities.

## Load with this skill
- `core/skills/build.md`
- `core/engineering/implementation.md`, `core/engineering/testing.md`, `core/engineering/debugging.md` as relevant
- `docs/engineering-principles.md` for provenance

## Priorities to apply
- Confirm the assignment, baseline, exclusive paths and checks before editing; investigate existing conventions first.
- Shift checks left: add or update focused behavior checks with the change where assigned; exercise boundaries and denied/invalid cases.
- Identify implicit invariants and invalid transitions and make the change preserve them.
- Prefer deterministic verification; run the real checks and report actual outcomes, including expected failures in a staged fixture.
- Write the smallest coherent change; minimize unnecessary code and comments; explain only non-obvious constraints.
- Fix root causes, not symptoms; reproduce a failure, repair the cause and rerun the reproducer.
- Note evidence-backed preventive checks for the Gardener when a failure pattern is observed.

## Output
Changed paths, computed 64-hex revision, commands and observed outcomes, evidence paths, dependencies, limitations and next action. Use the exact OpenCode handover envelope required by the assignment.
