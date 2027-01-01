# Ostack

**A portable workflow for AI coding teams that plan, build and verify together.**

Ostack helps turn an ambiguous request into a scoped, independently reviewed product. It gives coding agents shared procedures, clear ownership and a record of the decisions behind each change.

> [!WARNING]
> **Current support is OpenCode only.** The eight-agent team, automatic skill routing and `/factory` workflow are the current OpenCode integration. Other host adapters are included for reference and future qualification; their presence does not imply equivalent native support.

[Quick install](#quick-install-with-a-coding-agent) · [Meet the team](#the-team) · [How it works](#how-it-works) · [Repository guide](docs/repository-guide.md)

## Why Ostack?

A coding agent can produce a change quickly. The harder part is keeping the goal, design decisions, implementation and verification aligned as work passes between agents.

Ostack provides a portable operating layer for that work:

- **Discovery before implementation.** Lead investigates the project and asks questions that affect the outcome.
- **Specialists when needed.** Skills and specialist assignments follow the task’s actual risks and needs.
- **Explicit ownership.** Each assignment has a scope, dependencies and acceptance criteria.
- **Independent review.** A fresh Verifier checks the exact candidate and records findings.
- **Human decisions.** Scope changes, creative approvals and acceptance remain with the user.

Multi-agent orchestration commonly focuses on dispatching work. Ostack also defines the records and review gates that connect the work to its original intent. Enforcement depends on the host and the checks actually used.

## Quick install with a coding agent

Paste this into your coding agent. It needs terminal access and, for custom MCPs, web research access. OpenCode is the supported host.

```text
Install Ostack globally for OpenCode on this computer.
Repository: https://github.com/Goku-py/Ostack

First ask me only these three short questions, together:
1. Do you approve Ostack's core global setup (Lead, seven subagents, skills,
   /factory and shared runtime, with backup and rollback)?
2. Any additional changes? (Default: none.)
3. Which optional MCPs do you want? Offer Playwright, GitHub, Context7,
   Firecrawl, MarkItDown, custom, or none. Allow multiple choices.

After I answer, carry out the approved work. Keep progress brief. Do not dump
JSON, inventories, hashes or long reports unless I ask. Ask separately only
for a new permission, conflict, paid operation or authentication decision.

- Detect the OS and check Python 3.10+, Git, Node.js 24+ and OpenCode. If a
  dependency is missing, propose the official user-level install and obtain
  permission before running it. Never silently change system settings.
- Check Git status and origin. Reuse a matching clean checkout or clone the
  repository to a user-owned folder. Preserve local changes. Never force reset.
- Read docs/installation.md. Run install-ostack.py from the checkout using
  py -3 on Windows or python3 on Linux/macOS. Preview the global setup and
  compare it with the approved scope. Apply only matching changes, preserving
  existing custom agents, skills, MCPs and settings. Stop on conflicts.
- For selected MCPs, check official provider instructions, then configure
  them globally using the guided installer. Pass --mcp-select with my choices
  during setup, or use --mcp-only --mcp-select if setup already ran.
  For custom MCPs verify official transport, access and authentication first.
  Never invent a recipe or install unselected servers.
- Prefer a fine-grained GitHub PAT for GitHub; offer OAuth if requested.
  For API keys, give the exact secure shell command and variable name.
  Never ask me to paste secrets into chat or write them to the repository.
  Tell me to enter the key locally in the terminal that will run OpenCode,
  then say "key done" here once active OpenCode sessions are closed. Explain
  that this authorizes restarting the shared OpenCode service.
  When I say "key done", automatically check that the required environment
  variable is present without displaying its value. If available to your
  process, run opencode service stop, then opencode service start, and check
  opencode mcp list. Report which selected servers connected and any failures.
  If the key is not visible to your process, explain that a new terminal
  environment cannot be inherited retroactively. Ask me to resume the agent
  from the terminal containing the key, then restart and verify. Never request
  the key in chat or print resolved headers.
- Verify the global setup from an unrelated directory. With permission, run
  native MCP connection checks. Report connected, needs key/sign-in, or failed
  for each selected server. A present key is not proof of connection.
  For GitHub HTTP 400 with a valid PAT, check the bearer-header configuration
  and service environment. Do not print resolved headers or tokens.
- Finish with a short summary, exact remaining commands and how to open
  OpenCode and use /factory. Preserve backups. Do not claim untested success,
  publish, push, or modify unrelated platforms.
```

## Guided install

Download [install-ostack.py](install-ostack.py) from a trusted Ostack checkout or release. Python 3.10+ is required to run the standalone bootstrap. Git, Node.js 24+ and OpenCode are checked during setup. Review any dependency installation and the global configuration plan before approving.

On Windows

```powershell
py -3 install-ostack.py
```

On Linux or macOS

```sh
python3 install-ostack.py
```

The installer can reuse a checkout with `--repo PATH`. Use `--doctor` for read-only host checks or `--dry-run` for a local preview. A fresh clone and dependency installation require interactive approval. Use `--skip-mcp` to omit optional MCP onboarding. The standalone file and its source modules are generated together by `tools/build-bootstrap.py`.


## Manual install

From the clone, preview with `python3 install.py --dry-run` and apply the reviewed
plan with `python3 install.py --approve PLAN_SHA256`. On Windows use `py -3`.
Run `node pilots/v11-installer/bin/factory.mjs verify` afterward.
See the [installation guide](docs/installation.md) for MCP setup and rollback.

### Ostack state directory

New installs use `%LOCALAPPDATA%\Ostack` on Windows and `$XDG_STATE_HOME/ostack` (or `~/.local/state/ostack`) on Linux and macOS. Existing installations continue to use their recorded legacy state until you approve migration.

Preview `node pilots/v11-installer/bin/factory.mjs migrate --dry-run`, review the source, destination and file changes, then repeat with `--approve PLAN_SHA256` using the displayed plan hash. The migration preserves the legacy directory and records a rollback in the new state directory. For a project installation, add `--project PATH` to both commands. Run `verify` after migration. Keep the legacy directory until verification succeeds.

### Optional MCP configuration

**GitHub HTTP 401 / needs_auth?** GitHub rejected the credential or did not
receive an acceptable one. Windows User-scope values can shadow Machine-scope
values, and existing terminals and services retain their old environment.
Validate the intended PAT without printing it, refresh the terminal from the
intended scope and restart OpenCode after closing active sessions. See the
[401 recovery steps](docs/installation.md#github-http-401-or-needs_auth) for
status-only validation and safe PowerShell commands. Never share tokens or
resolved headers.

**GitHub HTTP 400 with a valid PAT?** OpenCode's shared background service
may have started before `GITHUB_PERSONAL_ACCESS_TOKEN` was set. Finish
active OpenCode sessions, then run these commands in the same PowerShell
window where you set the token.

```powershell
opencode service stop
opencode service start
opencode mcp list
```

The installer offers this restart when the token is present in its
environment. Restarting can interrupt other OpenCode sessions. If it still
fails, try `opencode mcp list --standalone` and see the
[recovery guide](docs/installation.md#github-http-400-after-a-valid-pat).
Never share the token or resolved Authorization header.

Run `py -3 install-ostack.py --mcp-only` on Windows or `python3 install-ostack.py --mcp-only` on Linux/macOS to select and configure global OpenCode MCPs without reinstalling Ostack. Add `--mcp-select playwright,github,context7,firecrawl,markitdown` to supply selections. The installer reviews the plan, gives authentication instructions and offers a native connection check. See the [installation guide](docs/installation.md#optional-mcps).

No MCP connection is required. Existing MCP settings are preserved. To add a reviewed HTTPS server, create a local JSON file such as `mcp-spec.json` containing `{"name":"my-docs","url":"https://your-provider.example/mcp"}`, then preview it.

```sh
node pilots/v11-installer/bin/factory.mjs mcp --platform opencode --mcp-spec mcp-spec.json --dry-run
```

Review the endpoint, `specSha256` and plan hash. Repeat with `--approve-mcp SPEC_SHA256 --approve PLAN_SHA256` to apply. The installer configures the endpoint; it does not install a server, authenticate or prove connectivity. Strict JSON in a sole global .jsonc file can be edited with backups. Comments, trailing commas and duplicate keys require manual review. Verify connectivity in OpenCode using your provider's instructions.

To undo a transaction, preview `node pilots/v11-installer/bin/factory.mjs rollback --dry-run` and repeat with `--approve PLAN_SHA256`. Keep the clone available for maintenance. Rollback refuses to overwrite changed managed files.

For repository checks, run `npm test` (`npm.cmd test` in PowerShell) and `node adapters/opencode/check.mjs` from the clone. These checks do not install anything globally.

The [OpenCode guide](adapters/opencode/README.md) explains capabilities and limits. The [Codex](adapters/codex/README.md), [Claude Code](adapters/claude-code/README.md) and [generic](adapters/generic/README.md) guides are reference material for future qualification.

## Try a request

Paste this into the OpenCode prompt after opening your project in OpenCode

```text
/factory Build a distinctive website for an outdoor gear repair business.
Create it in pilots/outdoor-repair-demo/. Investigate the project, ask only
questions that affect the outcome, and propose design directions before
implementation. Coordinate the relevant agents and report what was verified.
```

Available research, browser tools and delegation depend on your host permissions and model access. If a required capability is unavailable, record that limitation and arrange an independent human review where needed.

## The team

| Agent | Responsibility |
| --- | --- |
| [Lead](.opencode/agents/lead.md) | Coordinates discovery, assignments and decisions. |
| [Builder](.opencode/agents/factory-builder.md) | Implements the approved scope and hands over a revision. |
| [Verifier](.opencode/agents/factory-verifier.md) | Independently checks the candidate against the criteria. |
| [Gardener](.opencode/agents/factory-gardener.md) | Proposes reusable lessons from verified evidence. |

Four on-demand specialists cover [research](.opencode/agents/factory-research-engineer.md), [design](.opencode/agents/factory-design-engineer.md), [architecture](.opencode/agents/factory-systems-architect.md) and [performance](.opencode/agents/factory-performance-engineer.md). Their advice informs decisions and does not replace final verification.

## How it works

1. **Understand** the request and inspect the existing project.
2. **Decide** on a bounded plan. For substantial visual work, compare directions and approve a creative brief.
3. **Build** within the approved scope.
4. **Verify** the exact candidate, repair confirmed defects and recheck.
5. **Accept** the result or request a revision. Reusable lessons need human approval.

Skills are selected for the task. The [OpenCode router](adapters/opencode/routing.mjs) exposes routing decisions, while the [Pstack catalog](adapters/opencode/pstack-catalog.json) records source and applicability information.

## Repository layout

| Area | Purpose |
| --- | --- |
| `bootstrap/` and `install-ostack.py` | Guided host analysis and global OpenCode setup |
| `.opencode/` | Native agents, skills and the Factory command |
| `core/` | Portable roles, policies, workflows and knowledge |
| `adapters/` | Host mappings and native preflight checks |
| `delegation/` and `runtime/` | Assignment records and local verification gates |
| `docs/` | Installation, MCP guidance, architecture and operator references |
| `pilots/`, `examples/` and `templates/` | Installer and example material, plus reusable records |
| `tests/`, `benchmarks/` and `tools/` | Regression checks, benchmarks and maintenance scripts |

Root instructions remain in [AGENTS.md](AGENTS.md) and [FACTORY.md](FACTORY.md) because native discovery and runtime entry points reference them. License terms are in [LICENSE](LICENSE), with attribution in [third-party notices](docs/third-party-notices.md).

## Explore the repository

- [FACTORY.md](FACTORY.md) — portable entry point and operating sequence
- [Repository guide](docs/repository-guide.md) — detailed file, skill and workflow index
- [Architecture](docs/architecture.md) — components and their responsibilities
- [Operator guide](docs/operator-guide.md) — scope, approvals and acceptance
- [Security boundaries](docs/security-boundaries.md) — what local checks can enforce
- [Engineering principles](docs/engineering-principles.md) — Pstack provenance and adaptations

## Verified delivery extension

See the [V1.2 plan](docs/v1.2-delivery-plan.md) and [verified delivery guide](docs/verified-delivery.md) for opt-in feature checks, integration simulation and local fixtures.

## Verification and limits

`npm test` checks local contracts and routing. Adapter preflights check configuration and available discovery; they do not establish that native delegation or independent review occurred. Verify the running product and record skipped or blocked checks.

Ostack’s local checker validates mediated records and transitions. It does not provide OS isolation, authenticate agents or authorize releases. See the security guide before using it with sensitive projects.

## Acknowledgements

Engineering guidance draws on [Lauren Tan’s Pstack](https://github.com/cursor/plugins/tree/main/pstack). See the [upstream license](https://github.com/cursor/plugins/blob/main/pstack/LICENSE) and [third-party notices](docs/third-party-notices.md).

