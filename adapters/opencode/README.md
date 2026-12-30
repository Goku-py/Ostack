# OpenCode adoption

Start with [FACTORY.md](../../FACTORY.md). Discover the installed runtime's CLI, native agents and current permissions. Map Director, Builder and Verifier to task-specific native contexts where supported; require independent human verification when a fresh context is unavailable.

Record actual session and task provenance. The [normalizer](normalize.mjs) checks supplied OpenCode envelopes and uses the neutral V0.3 handover and transition validators. It does not launch a runtime or attest identities. Supply approved context independently to normalizeHandover. Use the [mediated entry](../../runtime/README.md) for graph and ledger checks.

Distinguish advertised, observed, procedural, enforced and unsupported capabilities. An envelope cannot establish technical enforcement. Record unavailable operations and use the [generic fallback](../generic/README.md). Do not change global configuration.

For substantial visual work, use authorized references and actual rendered review when available. Mandatory unavailable review remains blocked. Optional MCP discovery follows [MCP guidance](../../MCP.md). Never install or configure without approval.

For portable skill routing, load the matching actory-<skill> wrapper with the native skill tool. Read the canonical Core skill directly when the wrapper or tool is unavailable and record the limitation.

## Windows local preflight

From the package root, use an existing Node.js 24+ installation and an already
installed OpenCode CLI.

    node --test adapters/opencode/check.test.mjs
    node adapters/opencode/check.mjs

The first command checks local configuration and normalization without launching
OpenCode. The second discovers installed agents and reports failure if the CLI
is unavailable. Neither qualifies native execution.
