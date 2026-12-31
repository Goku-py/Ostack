---
name: factory-pstack-performance
description: "Measure comparable workloads, identify bottlenecks and qualify performance claims."
---
# factory-pstack-performance

Reviewed OpenCode adaptation of Pstack v0.15.51. Source provenance is pinned in `adapters/opencode/pstack-catalog.json`; this local guidance is the runtime content. It does not require Cursor, upstream downloads or new MCPs.

Apply only the specific items selected in the Lead route or the assigned task. Items marked manual require explicit request. Never assume a skill changes the Factory core, creative approval, independent review, tool limits or role permissions.

Read `core/engineering/performance.md`. Capture before/after on a comparable workload; report configuration, error rates, useful work, timing distribution and limits. Distinguish headless callback intervals from GPU and real-device performance. Measure the claimed outcome rather than an easy proxy; identify the actual limiting resource.

## Skill-specific adaptations

- [benchmark-checklist](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/benchmark-checklist/SKILL.md) (conditional) — Use for any material performance claim; distinguish diagnostic cadence from GPU timing.
- [principle-explain-the-number](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/principle-explain-the-number/SKILL.md) (conditional) — Use before reporting speed or eval improvements.
