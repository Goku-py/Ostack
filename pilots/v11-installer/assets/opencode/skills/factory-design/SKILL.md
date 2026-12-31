---
name: factory-design
description: Software Factory wrapper for the canonical design skill. Define product-specific direction, concepts, states and rendered review criteria.
---
# factory-design

Thin project-local wrapper. The canonical procedure is `core/skills/design.md`; read and follow it. The Universal Core stays canonical; creative references under `core/creative/` are authoritative, and this file only adds Software Factory routing and review discipline.

## Load with this skill
- `core/skills/design.md`
- `core/skills/design-references.md` through `factory-design-references` when useful for visual work; skip for routine backend work
- `core/creative/art-direction.md`, `core/creative/design-systems.md`, `core/creative/interaction-design.md`, `core/creative/responsive-design.md`, `core/creative/motion-design.md`, `core/creative/visual-review.md` as relevant
- `core/workflows/creative-development.md`
- `docs/engineering-principles.md` for provenance (Taste Skill, Cook and Impeccable informed; do not fetch or copy external assets or passages)

## Creative workflow requirements
- Record the audience, usage frequency, primary journeys and information priorities before choosing visuals.
- For significant visual work, explore two materially different concepts and justify the selected interaction and composition for the audience and journeys.
- Make product-specific decisions for typography, color, composition, spacing, states (loading, empty, error, success, focus, disabled) and responsive behavior; avoid generic card grids or decorative gradients without a job.
- Specify desktop, tablet and mobile behavior, keyboard access and reduced-motion behavior; keep motion purposeful.
- Plan for review of actual rendered output at desktop/tablet/mobile; if browser or render capability is absent, record the evaluation as BLOCKED or SKIPPED and require human visual review.
- Refinement is bounded to at most 2 repair rounds, with fresh renders after each repair.
- Restate the goal and invariants; prefer deterministic, observable critique criteria over subjective preferences.

## Output
A product-specific creative brief with chosen direction and reasons, typography/color/spacing/state specifications, responsive and accessibility notes, and observable criteria for `factory-critique` and `factory-verify`.
