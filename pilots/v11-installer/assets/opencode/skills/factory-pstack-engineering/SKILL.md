---
name: factory-pstack-engineering
description: "Implement approved changes, use focused regression checks and write clear code."
---
# factory-pstack-engineering

Reviewed OpenCode adaptation of Pstack v0.15.51. Source provenance is pinned in `adapters/opencode/pstack-catalog.json`; this local guidance is the runtime content. It does not require Cursor, upstream downloads or new MCPs.

Apply only the specific items selected in the Lead route or the assigned task. Items marked manual require explicit request. Never assume a skill changes the Factory core, creative approval, independent review, tool limits or role permissions.

Read `core/skills/build.md` for authorized implementation and relevant engineering references. Reproduce a bug before repairing it where possible. Keep changes small, model legal states and use existing machinery. Validate observable behavior and handle retry/failure semantics. Do not delete documentation or comments merely because of style. Return required handover and evidence; no new external integrations are implicit.

## Skill-specific adaptations

- [tdd](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/tdd/SKILL.md) (conditional) — Automatic for reproducible bugs with a cheap local test route.
- [no-comments](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/no-comments/SKILL.md) (conditional) — Adapt as a review lens; no automatic deletion of valuable comments or public contracts.
- [typescript-best-practices](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/typescript-best-practices/SKILL.md) (conditional) — Load only for TypeScript; adapt to project conventions.
- [unslop](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/unslop/SKILL.md) (conditional) — Apply to meaningful user-facing prose; design quality needs separate critique.
- [technical-writing](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/technical-writing/SKILL.md) (conditional) — Use for docs, decisions, handovers and public setup text.
- [principle-subtract-before-you-add](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-subtract-before-you-add/SKILL.md) (conditional) — Use for scoped simplification.
- [principle-build-the-lever](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-build-the-lever/SKILL.md) (conditional) — Use when it earns its cost, no new framework by default.
- [principle-make-operations-idempotent](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-make-operations-idempotent/SKILL.md) (conditional) — Use for sync, installs, retries and lifecycle operations.
- [principle-fix-root-causes](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-fix-root-causes/SKILL.md) (conditional) — Use for bugs and repeated defects.

`make-bot-ui` remains reference-only in the catalog; no vendor-specific integration is implemented.
