---
name: factory-critique
description: Software Factory wrapper for the canonical critique skill. Review actual rendered states at desktop, tablet and mobile and report concrete prioritized defects.
---
# factory-critique

Thin project-local wrapper. The canonical procedure is `core/skills/critique.md`; read and follow it. The Universal Core stays canonical; creative references under `core/creative/` are authoritative, and this file only adds Software Factory routing and review discipline.

## Load with this skill
- `core/skills/critique.md` and `core/skills/design.md`
- `core/skills/design-references.md` when research provenance is part of the visual brief
- `core/creative/visual-review.md`, `core/creative/responsive-design.md`, `core/creative/interaction-design.md`, `core/creative/motion-design.md` as relevant
- `docs/engineering-principles.md` for provenance (Taste Skill, Cook and Impeccable informed; do not fetch or copy external assets or passages)

## Creative review requirements
- Inspect the actual rendered interface, not just source or descriptions. Review desktop, tablet and mobile views, meaningful states, keyboard order/focus and reduced-motion behavior.
- Judge against the frozen product-specific brief and original criteria: audience, primary journeys, the selected concept from the two materially different concepts when significant, typography, color, composition, spacing, hierarchy and state handling.
- Report each material issue concretely with element, location, user impact and recommended correction. Do not self-award scores or invent arbitrary aesthetic bans.
- Route prioritized fixes to the owner and keep product edits out of the reviewer's hands.
- Bound refinement to at most 2 repair rounds; require fresh renders after each repair and compare them with the prior renders; stop and escalate if repairs are exhausted or unresolved.
- If browser or render capability is absent, mark rendered criteria BLOCKED or SKIPPED and require human visual review; never claim a rendered pass without inspection.
- Shift visual checks left by proposing deterministic checks for observable layout/accessibility defects where feasible.

## Output
Independent observations and prioritized findings with element, location, impact, correction, revision, fresh-render comparison and unresolved risks.
