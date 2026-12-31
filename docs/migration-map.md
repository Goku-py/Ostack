# Migration map

| Existing path | Destination or retention | Reason and compatibility |
|---|---|---|
| core/constitution.md, core/contracts/, core/policies/ | Retain | Protected authority and schema; checker fingerprint depends on these bytes |
| core/roles/, core/skills/ | Retain and expand active guidance | Preserve role and skill links |
| core/workflows/operation.md | Retain as orchestration authority | Add linked task-specific workflows |
| core/v03/contracts.mjs | Retain; invoke from runtime/mediated.mjs | Explicit opt-in graph and handover checks before existing append |
| tools/engine.mjs, tools/support.mjs, tools/factory.mjs | Retain | Preserve protected checker fingerprint and CLI |
| adapters/codex/, adapters/opencode/, adapters/v03/ | Retain | Preserve preflight and normalizers; add generic and Claude guides |
| docs/trusted-local-v1-operator.md, docs/v1-architecture-decision.md | Retain as advanced and historical context | New short entry guide links to them |
| evidence/, pilots/, existing tests/ | Retain unchanged | Preserve historical identity and failure evidence |
| README.md, AGENTS.md | Refresh entry links | Keep compatibility entry points |
| FACTORY.md, core/engineering/, core/creative/, templates/, examples/ | Add | Portable entry, actionable references and reusable briefs |
| runtime/, tests/factory/ | Add separate mediated entry and focused tests | No changes to protected checker or tests; old CLI remains record-only |
