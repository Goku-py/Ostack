# Runtime adoption

Start with [FACTORY.md](../FACTORY.md). Select the host guide and verify current permissions and capabilities in the active session.

- [Codex](../adapters/codex/README.md) describes native delegation and static bootstrap checks.
- [OpenCode](../adapters/opencode/README.md) provides envelope normalization and a CLI preflight.
- [Claude Code](../adapters/claude-code/README.md) provides adoption guidance.
- [Generic](../adapters/generic/README.md) defines procedural fallback.

From PowerShell at the package root, using existing tools

    node adapters/codex/check.mjs
    node adapters/opencode/check.mjs

OpenCode needs an already installed CLI. A missing CLI blocks that preflight. Neither check establishes actual native delegation, independent review or host isolation. Use an independent human when a fresh review context cannot be established.

Private historical archives and their replay tools are excluded from this distribution.
