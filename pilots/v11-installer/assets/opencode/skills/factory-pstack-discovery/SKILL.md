---
name: factory-pstack-discovery
description: "Understand outcomes, material uncertainty, evidence and domain research."
---
# factory-pstack-discovery

Reviewed OpenCode adaptation of Pstack v0.15.51. Source provenance is pinned in `adapters/opencode/pstack-catalog.json`; this local guidance is the runtime content. It does not require Cursor, upstream downloads or new MCPs.

Apply only the specific items selected in the Lead route or the assigned task. Items marked manual require explicit request. Never assume a skill changes the Factory core, creative approval, independent review, tool limits or role permissions.

Read `core/skills/understand.md` and `core/skills/investigate.md`. State the user outcome, actual evidence and unresolved assumptions. Ask only material questions; choose reversible details within scope. Separate sources from inferences. Follow allowed source access and cite exact relevant sources; report missing research capabilities without inventing findings.

## Skill-specific adaptations

- [setup-pstack](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/setup-pstack/SKILL.md) (manual) — Adapt as optional OpenCode setup. Inherit the configured model by default; only use known available alternatives.
- [poteto-help](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/poteto-help/SKILL.md) (manual) — On demand; help should not start implementation.
- [in-your-own-words](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/in-your-own-words/SKILL.md) (conditional) — Automatic for substantial tasks; record assumptions.
- [sharpen](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/sharpen/SKILL.md) (conditional) — Use for vague complex tasks without silently widening scope.
- [reframe](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/reframe/SKILL.md) (conditional) — Use for poorly defined products; hand back language and actionable implications.
- [how](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/how/SKILL.md) (conditional) — Use for unfamiliar code and system boundaries.
- [why](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/why/SKILL.md) (conditional) — Use only on accessible records; respect Git trust restrictions.
- [recall](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/recall/SKILL.md) (manual) — Use for resumed work with authorized history; avoid stale claims.
- [ketchup](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/ketchup/SKILL.md) (manual) — On demand progress briefing.
- [ketchup-video](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/ketchup-video/SKILL.md) (manual) — Optional presentation format; skip if rendering unavailable.
- [teach](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/teach/SKILL.md) (manual) — On demand, e.g. explain a change with diagrams.
- [bro](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/bro/SKILL.md) (manual) — On demand, no technical work.
