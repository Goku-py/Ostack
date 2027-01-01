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

Copy the full prompt below into a coding agent with terminal and web access. It guides the agent through installation, optional MCP setup, verification and recovery. OpenCode is the supported host. The agent should request your approval for system changes, global configuration and authentication.

```text
Install and configure Ostack globally for OpenCode on this computer.
Repository: https://github.com/Goku-py/Ostack

Act as the installation coordinator. Use your available terminal, file tools and
web research tools. Complete all authorized steps in order. Explain progress
briefly and resume from the last successful step if something fails. Ask me
only when you need a decision, permission, or secure authentication.

1. Inspect the host.
   Identify the OS, architecture, shell, home and available disk access.
   Check Python 3.10+, Git, Node.js 24+, npm and OpenCode. Check versions
   and executable paths. Inspect the existing Ostack checkout and global
   OpenCode configuration if present. Do not print secrets or full config.
   Explain missing or incompatible dependencies and their official sources.

2. Prepare dependencies and the repository.
   For missing dependencies, propose the official installation method for
   this OS and ask before installing anything. Prefer user-level installs.
   If PATH has not refreshed, explain how to reopen the terminal and resume.
   Clone the repository into a suitable user-owned directory, or reuse a
   matching checkout. Check its origin and Git status first. Preserve local
   changes. Only offer a fast-forward update for a clean checkout; never
   reset, force-pull, overwrite or delete user files.

3. Inspect and run the guided installer.
   Read README.md, docs/installation.md and the installer help in the clone.
   Check PUBLIC-MANIFEST.json using the installer. On Windows run
   `py -3 install-ostack.py`; on Linux/macOS run `python3 install-ostack.py`.
   Use the cloned directory as the working directory. If the tool needs an
   approval, show the exact plan, destination paths and backup/rollback
   behavior. Apply only the reviewed plan. Install globally so the setup
   works from unrelated projects, with Lead as the default primary agent,
   seven subagents, 17 skill wrappers, /factory and the shared runtime.
   Preserve custom agents, skills, MCPs and unrelated OpenCode settings.
   Stop on a conflict and offer a reviewed resolution. Do not silently
   replace settings or change other coding platforms.

4. Ask which optional MCPs I want.
   Offer Playwright, GitHub, Figma, Context7, Firecrawl, Sentry, MarkItDown,
   custom MCPs, or none. Let me choose multiple. Explain the access each
   selected server needs, local package downloads, possible charges and
   authentication. Do not enable unselected servers.

5. Research and configure the selections.
   With web access permission, search for each selected MCP's official
   documentation and current OpenCode installation instructions. Open the
   official source and record its URL, transport, endpoint or pinned local
   package, dependencies, authentication options and permissions. Check
   custom MCPs the same way. If official instructions cannot be verified,
   report the gap and request the official link; do not invent a command.
   Use the guided installer's reviewed recipes or a validated HTTPS spec.
   For unsupported local commands or transports, explain the official
   manual procedure and request separate approval before executing it.
   Review the global MCP plan and get approval before applying it.

6. Handle authentication securely.
   Offer OAuth and API-key/PAT options when the provider supports them.
   GitHub's OpenCode OAuth can fail with a dynamic client registration
   error. Offer a fine-grained GitHub PAT as the recommended fallback,
   limited to the repositories and permissions I need. Use the official
   token creation page https://github.com/settings/personal-access-tokens.
   For OAuth, give the provider's supported command, such as
   `opencode mcp auth github`, and let me complete the browser flow.
   Explain that the browser must return to the waiting OpenCode process.
   If the callback fails, check the reported error and official provider
   guidance. Retry the supported flow or offer the documented PAT option.
   Never copy authorization codes or callback URLs into chat.
   For keys, give the exact environment variable and a secure local input
   command. GitHub uses GITHUB_PERSONAL_ACCESS_TOKEN, Context7 uses
   CONTEXT7_API_KEY, and Firecrawl uses FIRECRAWL_API_KEY. For example,
   PowerShell 7 can use `$env:GITHUB_PERSONAL_ACCESS_TOKEN = Read-Host -MaskInput "GitHub PAT"`.
   Explain how to set it in my shell and restart OpenCode from that shell.
   Never ask me to paste secrets into chat, print them, write them into
   tracked files or put them in command-line arguments. Report missing
   credentials as pending. If one sign-in fails, continue with the others
   and explain how to retry that server.
   If a valid GitHub PAT still produces HTTP 400 with a badly formatted
   Authorization header, check whether the shared OpenCode service inherited
   the variable. After I finish active sessions and approve a restart, run
   opencode service stop and opencode service start from the same terminal
   containing the PAT. Recheck with opencode mcp list.

7. Verify and report.
   Run the installer's static verification and the OpenCode preflight.
   From a fresh unrelated directory, check native agent discovery, Lead
   default selection, skill discovery and /factory availability. Distinguish
   installed files from actual native skill loading and delegation. If I
   authorize a live test, run a small task with a Builder and a fresh
   independent Verifier and inspect their actual handovers and results.
   Ask before checks that contact configured MCP servers or incur cost.
   Check each selected MCP's native connection status and, if authorized,
   a minimal read-only tool call. A configured server or present key alone
   does not prove a connection. Report PASS, FAIL, PENDING or NOT RUN for
   every check, with the reason and exact next action for failures.

8. Finish and leave a recovery path.
   Summarize installed versions, global paths, selected MCPs, authentication
   still needed, and verification results. Give the command to open OpenCode
   in any project and use /factory. Explain how to rerun MCP onboarding
   with `install-ostack.py --mcp-only` and how to preview rollback using
   the installer guide. Keep transaction backups. If a mandatory check fails,
   diagnose it and propose the smallest safe repair. Do not claim success
   for untested behavior. Do not commit, push, publish or deploy anything.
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

