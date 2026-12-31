# Runtime adoption

Start with [FACTORY.md](../FACTORY.md) and select the host guide.

- [Codex](../adapters/codex/README.md) has native delegation procedures. The bootstrap checks local records and reports CLI availability.
- [OpenCode](../adapters/opencode/README.md) has envelope normalization and a local CLI preflight. Native qualification remains unestablished.
- [Claude Code](../adapters/claude-code/README.md) provides adoption guidance. Runtime execution remains unverified.
- [Generic](../adapters/generic/README.md) defines minimum capabilities and sequential fallback.

All hosts must discover current permissions and report unsupported operations. Independent review requires a distinct context or independent human. No guide qualifies production enforcement.

## Windows setup and historical checks

From PowerShell at the package root, use the existing Node.js 24+ installation.
No install, account setup or configuration changes are required.

    node adapters/codex/check.mjs
    node adapters/opencode/check.mjs

OpenCode requires an existing CLI for its agent discovery. If unavailable,
record the preflight as blocked and use the generic guide where appropriate.
These checks do not establish native delegation, independent review or host
isolation. Inspect current permissions before any execution.

The clean package excludes private archives. If you have a separately authorized
copy of the original evidence, the following optional checks inspect recorded
artifacts.

    node adapters/codex/check.mjs --history-integrity
    node adapters/codex/check.mjs --audit
    $env:FACTORY_HISTORICAL_REPLAY='1'
    node --test adapters/opencode/candidate.test.mjs
    Remove-Item Env:FACTORY_HISTORICAL_REPLAY

Codex history integrity checks pinned V0.1 policy, snapshot and ledger heads.
The original evaluator is unavailable, so this does not reproduce its decisions.
The retained A and B runs end at VERIFYING. The audit therefore cannot establish
readiness. OpenCode checks the pinned recorded manifest, handover and evidence
hashes. It does not compare an old candidate to today's mutable files. Current
work still needs current revision checks and independent review.
