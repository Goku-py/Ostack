# Architecture

[FACTORY.md](../FACTORY.md) is the portable entry. The constitution, roles, skills, domain references and workflows under core/ define procedures. Templates and examples support operator input. Runtime adapters map neutral contracts to host capabilities. The Director creates temporary specialist assignments as needed using the [portable delegation contract](../delegation/README.md). The four core roles remain stable, and specialty names are open-ended.

The existing tools/ engine validates supplied events, policy and revision. The separate [mediated entry](../runtime/README.md) adds V0.3 plan and handover checks before append. The original CLI remains available and omits those extra checks. Dispatch, scheduling and identity verification depend on the host and Director. No background scheduler exists.

Read the [migration map](migration-map.md) for retained paths and [security boundaries](security-boundaries.md) for limits.

See [reference provenance](engineering-principles.md) for the source of these principles.
