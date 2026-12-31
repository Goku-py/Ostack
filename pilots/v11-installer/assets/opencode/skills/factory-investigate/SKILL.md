---
name: factory-investigate
description: Software Factory wrapper for the canonical investigate skill. Trace the actual system and invariants before any edit.
---
# factory-investigate

Thin project-local wrapper. The canonical procedure is `core/skills/investigate.md`; read and follow it. The Universal Core stays canonical and this file only adds Software Factory routing and priorities.

## Load with this skill
- `core/skills/investigate.md`
- `core/engineering/architecture.md`, `core/engineering/debugging.md`, `core/engineering/testing.md` as relevant
- `docs/engineering-principles.md` for provenance

## Priorities to apply
- Investigate the actual code, entry points, state changes and existing checks before editing anything.
- Identify implicit invariants and invalid transitions; write down the valid transitions, rejected transitions and boundary conditions.
- Prefer deterministic reproduction and verification; reduce a failure to a minimal failing case where possible.
- Point each finding at an actual path or observed behavior; flag unknowns instead of guessing.

## Output
Relevant paths, data flow, invariants, invalid transitions, existing checks, reproduced failures and unresolved unknowns.
