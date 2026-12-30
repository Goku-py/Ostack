# Mediated local entry

Run from the project root. The original [checker](../tools/README.md) owns the ledger and remains available for compatibility. The new entry calls its append function after checking the V0.3 plan at BUILDING and the handover at CHECKING.

    node runtime/mediated.mjs .factory/runs/<run>/events.jsonl <bundle.json> <product-root>

The bundle contains `event` in the original checker format and, for BUILDING and CHECKING, `context` with `taskId`, `plan` and, for CHECKING, `handover`. A plan contains `tasks` with `id`, `dependsOn`, `paths`, plus `completed` IDs. Handover contains taskId, actor, revision, commands, evidence, dependencies, changedPaths and nextAction. The event itself must satisfy the original checker schema. Use the original guide for the full event sequence. First create a proposal and approval through this entry; supply context when the ledger exists.

The Director must establish the approved plan, actual completion of prerequisites, real identities, tool permissions and provenance separately. Context is supplied by the caller and is not authenticated or persisted by this wrapper. The checker validates the ledger's single product root; graph checks do not create a multi-root ledger or a scheduler. Separate task ledgers and explicit dependency coordination are required for parallel units. Direct use of the original CLI bypasses these additional gates. Neither path intercepts shell operations. Historical records remain unchanged.
