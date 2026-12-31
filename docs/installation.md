# Guided installation

The standalone [install-ostack.py](../install-ostack.py) guides host inspection, dependency preparation, checkout, global OpenCode setup, verification and optional MCP onboarding. Python 3.10+ is required to start it. The existing Node.js 24+ transaction engine manages the actual Ostack files.

## Run

From a trusted copy of the standalone file, run `py -3 install-ostack.py` on Windows or `python3 install-ostack.py` on Linux and macOS. If the script is already in a checkout, it reuses that checkout. Otherwise the default destination is `~/Ostack`. Use `--repo PATH` to select a different destination.

`--doctor` inspects the host without installing. `--dry-run` previews local setup without cloning or installing. `--update` offers a fast-forward update to a clean checkout. `--skip-mcp` skips optional onboarding. The launcher displays each dependency plan and the global file plan for approval. Some platforms require manual dependency installation. Refresh PATH and rerun if a newly installed tool is not visible.

## Global setup

The installer writes the eight OpenCode agents, 17 skill wrappers, command and runtime to user-level locations. It selects `factory-director` as the primary agent. Existing configurations and custom skills are preserved unless a supported replacement is explicitly reviewed. The transaction engine records backups and supports rollback.

The installer runs static verification and offers a native discovery check. A native listing does not establish that delegation or a model-driven skill invocation occurred. Open a new OpenCode session in an unrelated project and check the default and skill selector. Use the [OpenCode guide](../adapters/opencode/README.md) for host-specific limits.

## Optional MCPs

Select integrations during setup or skip them. Review the displayed endpoint and permissions before approving a batch. Only supported remote HTTPS presets and user-supplied reviewed HTTPS specifications are configured automatically. Other integrations require their provider's instructions. Local servers, API-key headers and provider-specific policies are not inferred.

Authentication is handled by the provider or OpenCode's supported authentication flow. Never paste tokens into the installer or chat. Connecting can disclose account or project data and may incur provider costs. Review access before signing in. A configured server may still need authentication or fail to connect. Native connectivity checks are optional because they can contact configured servers. Unverified results remain unverified.

See the [MCP guide](mcp.md) and [OpenCode MCP documentation](https://opencode.ai/docs/mcp-servers). Global JSONC containing comments or other unsupported syntax requires manual review.

## Recovery

Review the transaction report and use the existing Node installer to preview rollback from the checkout:

```sh
node pilots/v11-installer/bin/factory.mjs rollback --dry-run
```

Repeat with `--approve PLAN_SHA256` only after reviewing the returned plan. Changed managed files are protected. Avoid deleting Ostack state or backups before recovery.

## Source layout

| Path | Purpose |
| --- | --- |
| `install-ostack.py` | Generated standalone bootstrap |
| `bootstrap/` | Editable host, dependency, repository, coordinator and MCP onboarding modules |
| `tools/build-bootstrap.py` | Regenerate or check the standalone launcher |
| `install.py` | Python entry to the existing Node setup transaction |
| `pilots/v11-installer/` | Configuration, managed files, backups and rollback |
| `tests/bootstrap/` | Isolated bootstrap tests |
| `tests/installer-python/` | Setup wrapper tests |

After editing bootstrap modules, run `python3 tools/build-bootstrap.py` and check with `python3 tools/build-bootstrap.py --check`. Run tests with `python3 -m unittest discover -s tests/bootstrap` and `npm test` from the repository root.
