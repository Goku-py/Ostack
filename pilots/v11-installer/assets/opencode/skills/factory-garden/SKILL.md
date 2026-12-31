---
name: factory-garden
description: Software Factory wrapper for the canonical garden skill. Link observed evidence to causes and propose at most one validated prevention for human approval.
---
# factory-garden

Thin project-local wrapper. The canonical procedure is `core/skills/garden.md`; read and follow it. The Universal Core stays canonical and this file only adds Software Factory routing and priorities.

## Load with this skill
- `core/skills/garden.md`
- `core/engineering/testing.md` and `docs/engineering-principles.md` for prevention and provenance
- Observed verification reports, raw session records and evidence referenced by the run

## Priorities to apply
- Link each proposed lesson to observed evidence and its root cause; do not promote preferences into rules.
- Propose at most one prevention, or record NO_ACTION with the reason.
- Prefer a deterministic, executable check (shift checks left) when the failure is reliably detectable; otherwise propose a concise guidance change.
- Validate the proposed prevention against a failing case and a valid case where possible; record both results.
- Propose retirement or consolidation of redundant guidance only through review.
- Request human approval before any permanent change; never edit policy, product or historical evidence.

## Output
A proposal JSON with decision, evidence, cause, prevention, validation, owner and review date, written only under the assigned gardener evidence path.
