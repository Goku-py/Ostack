# Architecture and invariants

**Use when** — A new boundary, stateful change or migration.

**Inputs** — Existing dependencies, contracts and compatibility requirements.

**Procedure** — Map responsibilities and data flow. List invariant and invalid transitions. Compare the simplest viable designs against change cost and failure modes. Validate at trust boundaries; record meaningful trade-offs.

**Output** — Boundary map, decision and invariant checks.

**Verify** — Exercise valid and invalid transitions and compatibility boundaries.

**Watch for** — Speculative layers and implicit state.

Trace implicit state machines before changing behavior. List valid transitions, rejected transitions and invariants across each state. Prefer checks at trust boundaries and test the smallest counterexample to each important invariant.

See [reference provenance](../../docs/engineering-principles.md) for the source of these principles.
