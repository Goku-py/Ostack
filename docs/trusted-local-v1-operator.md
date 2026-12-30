# Trusted-local operator guide

Read the [constitution](../core/constitution.md), [Codex procedure](../adapters/codex/README.md), [dispatch workflow](../core/workflows/operation.md) and [checker guide](../tools/README.md). Only the human grants scope.

## Start

Use Node.js 24+ from the package root. Run the checks in [README](../README.md). Ask the Director to inspect the project and propose a bounded task. Record objective, scope, non-goals, owner, paths, baseline, risk, checks, criteria, budget, stop conditions and rollback. Validate the task shape with the CLI and obtain the actual human decision before dispatch.

## Coordinate

Assign one writer per path. Use native delegation when available and a fresh independent review context for verification. Otherwise require independent human review. Compare revisions before and after verification. Record actual identities and results in a fresh run directory.

For visual work, define audience, distinct directions, accessibility and responsive criteria. Inspect actual renders. Record unavailable mandatory checks as blocked.

## Boundaries

The checker validates supplied records and fingerprints. It does not authenticate actors, intercept shell access, isolate processes or release work. Escalate protected changes and stop on denial or exhausted budget.
