---
name: factory-pstack-architecture
description: "Model domain boundaries, compare architectures and challenge repeated failures."
---
# factory-pstack-architecture

Reviewed OpenCode adaptation of Pstack v0.15.51. Source provenance is pinned in `adapters/opencode/pstack-catalog.json`; this local guidance is the runtime content. It does not require Cursor, upstream downloads or new MCPs.

Apply only the specific items selected in the Lead route or the assigned task. Items marked manual require explicit request. Never assume a skill changes the Factory core, creative approval, independent review, tool limits or role permissions.

Read `core/engineering/architecture.md`. Record constraints, data model, trust/write boundaries, interfaces, ownership and tradeoffs. Compare viable alternatives when a material decision exists. Trace actual call sites. Test the premise when repeated fixes fail. Preserve approved external contracts; seek evidence rather than impose a new abstraction.

## Skill-specific adaptations

- [blast-radius](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/blast-radius/SKILL.md) (conditional) — Use for cross-boundary changes and risky diffs.
- [architect](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/architect/SKILL.md) (conditional) — Use when interfaces, state or architecture materially change.
- [principle-foundational-thinking](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-foundational-thinking/SKILL.md) (conditional) — Use before stateful or cross-module implementation.
- [principle-redesign-from-first-principles](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-redesign-from-first-principles/SKILL.md) (conditional) — Use when patches repeat; stay within approved scope.
- [principle-attack-the-premise](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-attack-the-premise/SKILL.md) (conditional) — Use after repeated failure, e.g. MCP startup timing.
- [principle-minimize-reader-load](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-minimize-reader-load/SKILL.md) (conditional) — Use for confusing architecture or code review.
- [principle-outcome-oriented-execution](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-outcome-oriented-execution/SKILL.md) (conditional) — Use for scoped migrations; preserve required compatibility.
- [principle-model-the-domain](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-model-the-domain/SKILL.md) (conditional) — Use when conditionals or state duplication signal modeling issues.
- [principle-boundary-discipline](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-boundary-discipline/SKILL.md) (conditional) — Use for API, config, input, authorization and error handling.
- [principle-type-system-discipline](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-type-system-discipline/SKILL.md) (conditional) — Use for typed code; verify boundary parsing.
- [principle-migrate-callers-then-delete-legacy-apis](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-migrate-callers-then-delete-legacy-apis/SKILL.md) (conditional) — Conditional; never remove a public contract without approval.
- [principle-separate-before-serializing-shared-state](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-separate-before-serializing-shared-state/SKILL.md) (conditional) — Use across agent assignments and concurrent services.
