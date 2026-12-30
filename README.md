# V1.1 CI qualification development branch

This self-contained branch is for qualification only. V1.0-R and the original
repaired candidate remain untouched. V1.1 remains open.

## Candidate

The candidate/ directory is a byte-identical copy of the independently verified
Windows Codex repair. It contains 33 files. SHA-256 is
06a385479c234232d09da0284773c35fbd6d0b42e4127047e3fa2a811d5f91b4 over
JSON containing sorted slash-relative path and file SHA-256 pairs. The harness
checks the digest before and after execution. The candidate includes historical
workflow templates under candidate/.github. GitHub only activates workflows
under the repository root .github/workflows.

## Local qualification

From the branch root run node qualify.mjs. Node 24+ and its bundled npm CLI
are required. The harness packs and installs the package offline into an isolated
prefix, runs the installed CLI from an unrelated directory, and exercises
setup, sync, rollback, init, verify and uninstall with synthetic configurations.
It checks preservation of personal files and MCP entries. Set
FACTORY_QUALIFICATION_OUTPUT to an existing output directory to retain results
outside the checkout. CI uses RUNNER_TEMP by default. Fresh observations are
retained, and the unrelated empty working directory is recorded in results.
The harness creates its own isolated npm cache and disables lifecycle scripts.
It does not execute models or contact MCP endpoints.

Native Codex/OpenCode/Claude discovery requires separately provisioned runtimes
and isolated native probes. The default workflow performs static lifecycle
checks only. For Codex, the verified Windows 0.180.0 placement is
CODEX_HOME/skills. Other versions require explicit placement until qualified.
The candidate's opt-in checks/native-codex-skills.mjs can be reviewed and run
separately on an authorized isolated host. Do not infer native discovery from
static checks. OpenCode 2.7.0 skill listing returned empty and local MCP
connections returned 404 in Windows observations. Claude Code was unavailable.

## CI activation boundary

The workflow is prepared locally with workflow_dispatch only. No remote
workflow has been activated or pushed. Destination, workflow and activation
require separate human approval. Native Linux and macOS runs remain untested.

See CI-SECURITY.md for permissions and QUALIFICATION.md for local observations.
