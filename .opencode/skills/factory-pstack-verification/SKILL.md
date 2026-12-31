---
name: factory-pstack-verification
description: "Challenge assumptions with independent, reproducible evidence and explicit limitations."
---
# factory-pstack-verification

Reviewed OpenCode adaptation of Pstack v0.15.51. Source provenance is pinned in `adapters/opencode/pstack-catalog.json`; this local guidance is the runtime content. It does not require Cursor, upstream downloads or new MCPs.

Apply only the specific items selected in the Lead route or the assigned task. Items marked manual require explicit request. Never assume a skill changes the Factory core, creative approval, independent review, tool limits or role permissions.

Read `core/skills/verify.md`. Keep independent review product-read-only and tied to the exact candidate revision. Check real artifacts and negative boundary cases; record pass, fail, blocked or skipped. For visual work exercise the running experience, including interaction, responsive layout, keyboard and animation where applicable. Formal methods require an explicit assignment and available tools; do not claim proof from a diagram.

## Skill-specific adaptations

- [interrogate](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/interrogate/SKILL.md) (conditional) — Use adversarial testing for contested or risky work; fresh reviewer remains read-only.
- [create-verification-skill](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/create-verification-skill/SKILL.md) (manual) — Use when a project lacks a repeatable real-artifact verification path; Builder owns authorized writes.
- [maintain-verification-skill](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/maintain-verification-skill/SKILL.md) (manual) — Use when relevant product changes render the map stale.
- [create-formal-verification-skill](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/create-formal-verification-skill/SKILL.md) (manual) — Conditional for high-risk concurrency, retry or parser logic; no tool installs by default.
- [maintain-formal-verification-skill](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/maintain-formal-verification-skill/SKILL.md) (manual) — Conditional for an existing formal proof artifact.
- [statechart](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/statechart/SKILL.md) (manual) — Optional for formal-model tasks; simple state diagrams may be used without claiming formal proof.
- [principle-prove-it-works](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-prove-it-works/SKILL.md) (conditional) — Require evidence for claims of completion.
- [principle-test-behavior-not-implementation](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-test-behavior-not-implementation/SKILL.md) (conditional) — Use for testing and review.
