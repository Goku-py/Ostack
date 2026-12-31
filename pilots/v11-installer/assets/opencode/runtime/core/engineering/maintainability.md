# Maintainability and refactoring

**Use when** — Code is hard to change.

**Inputs** — Existing behavior, tests and change pressure.

**Procedure** — Protect behavior with checks. Improve names and structure locally, remove unused abstractions and consolidate proven duplication. Keep compatibility explicit.

**Output** — Behavior-preserving change.

**Verify** — Run regression checks and inspect public interfaces.

**Watch for** — Broad rewrites without demonstrated benefit.
