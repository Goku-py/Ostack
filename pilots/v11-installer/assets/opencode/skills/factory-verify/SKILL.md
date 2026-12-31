---
name: factory-verify
description: Software Factory wrapper for the canonical verify skill. Independently check original criteria against the exact candidate revision without editing the product.
---
# factory-verify

Thin project-local wrapper. The canonical procedure is `core/skills/verify.md`; read and follow it. The Universal Core stays canonical and this file only adds Software Factory routing and priorities.

## Load with this skill
- `core/skills/verify.md`
- `core/workflows/verification-and-repair.md`
- `core/engineering/testing.md`, `core/engineering/security.md` as relevant
- `docs/engineering-principles.md` for provenance

## Priorities to apply
- Work in a fresh context from the original criteria and exact candidate revision; do not rely on the Builder's summary.
- Inspect the actual code, evidence and raw session records, then rerun the checks yourself with deterministic commands.
- Exercise implicit invariants and invalid transitions, including denied/unauthorized paths and boundary inputs.
- Report each criterion as `PASS`, `FAIL`, `SKIPPED` or `BLOCKED`; bind findings to the revision observed before and after checks.
- For defects record location, reproduction, observed versus expected result and impact; route them to the owner. Never fix your own findings.
- Note root causes and any evidence-backed preventive check; skipped or blocked mandatory checks prevent a passing decision.

## Output
A revision-bound verification report under the assigned verifier evidence path with commands, criterion statuses, failing cases and limitations. Require human review if independence or a mandatory check is unavailable.
