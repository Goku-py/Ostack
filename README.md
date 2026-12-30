# Software Factory

A trusted-local workflow for coding agents. Start with [FACTORY.md](FACTORY.md) and the [getting started guide](docs/getting-started.md).

## Windows and Codex

Use an existing Node.js 24+ installation. Open PowerShell at this package root. No installation or configuration changes are needed.

    node --version
    node --test tests/engine/*.test.mjs tests/v02/*.test.mjs tests/v03/*.test.mjs tests/factory/*.test.mjs adapters/opencode/check.test.mjs delegation/*.test.mjs
    node adapters/codex/check.mjs

Open this folder in Codex and follow the [Codex guide](adapters/codex/README.md). Ask the agent to read FACTORY.md and propose a supervised task. Review scope before execution and independent findings before acceptance.

    Read FACTORY.md. Goal: <outcome>. Mode: supervised.
    Ask before scope changes. Present evidence for my acceptance.

## Capabilities

The local checker validates records, scoped transitions and live content fingerprints. Native delegation and independent review depend on the active host. Direct shell access remains outside the checker. There is no authenticated approval, OS or network confinement, hard token cap, release executor or automatic deployment.

[OpenCode](adapters/opencode/README.md) includes a local preflight requiring an existing CLI. [Claude Code](adapters/claude-code/README.md) and [generic](adapters/generic/README.md) guides describe procedural adoption. Runtime qualification requires separate observation.

See [architecture](docs/architecture.md), [security boundaries](docs/security-boundaries.md), [runtime adoption](docs/runtime-adoption.md) and [reference provenance](docs/engineering-principles.md). Historical private observations are excluded. Original contributions are licensed under [MIT](LICENSE). See [third-party notices](THIRD-PARTY-NOTICES.md) for applicable notices and reference limitations.
