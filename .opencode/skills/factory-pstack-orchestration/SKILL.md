---
name: factory-pstack-orchestration
description: "Route bounded tasks, isolate ownership, compare plans and record decisions."
---
# factory-pstack-orchestration

Reviewed OpenCode adaptation of Pstack v0.15.51. Source provenance is pinned in `adapters/opencode/pstack-catalog.json`; this local guidance is the runtime content. It does not require Cursor, upstream downloads or new MCPs.

Apply only the specific items selected in the Lead route or the assigned task. Items marked manual require explicit request. Never assume a skill changes the Factory core, creative approval, independent review, tool limits or role permissions.

Read `core/workflows/operation.md` and `core/skills/plan.md`. Use the Lead task map and existing approval contract. Independent roles exchange scoped proposals and evidence through the decision log. Preserve dissent. Serialize shared writes. Never treat a route as permission to dispatch or widen scope; no mandatory specialist or extra review for trivial help.

## Skill-specific adaptations

- [poteto-mode](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/poteto-mode/SKILL.md) (conditional) — Adapt into automatic Lead routing; no mandatory slash command or Cursor-only tools.
- [swarm](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/swarm/SKILL.md) (conditional) — Use only when useful; parent owns task map and dispatch.
- [figure-it-out](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/figure-it-out/SKILL.md) (conditional) — Use for unusual complex work; avoid additional bureaucracy for small work.
- [show-me-your-work](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/show-me-your-work/SKILL.md) (conditional) — Use for multi-phase or consequential decisions in the existing evidence ledger.
- [principle-laziness-protocol](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-laziness-protocol/SKILL.md) (conditional) — Prefer existing machinery for routine work.
- [principle-sequence-verifiable-units](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-sequence-verifiable-units/SKILL.md) (conditional) — Use for multi-step tasks.
- [principle-guard-the-context-window](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-guard-the-context-window/SKILL.md) (conditional) — Use for wide or long-running work.
- [principle-never-block-on-the-human](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-never-block-on-the-human/SKILL.md) (conditional) — Adapt with existing approval and permission boundaries intact.
