# Ostack

**A portable workflow for AI coding teams that plan, build and verify together.**

Ostack helps turn an ambiguous request into a scoped, independently reviewed product. It gives coding agents shared procedures, clear ownership and a record of the decisions behind each change.

> [!WARNING]
> **Current support is OpenCode only.** The eight-agent team, automatic skill routing and `/factory` workflow are the current OpenCode integration. Other host adapters are included for reference and future qualification; their presence does not imply equivalent native support.

[Quick install](#quick-install-for-opencode) · [Meet the team](#the-team) · [How it works](#how-it-works) · [Repository guide](docs/repository-guide.md)

## Why Ostack?

A coding agent can produce a change quickly. The harder part is keeping the goal, design decisions, implementation and verification aligned as work passes between agents.

Ostack provides a portable operating layer for that work:

- **Discovery before implementation.** Lead investigates the project and asks questions that affect the outcome.
- **Specialists when needed.** Skills and specialist assignments follow the task’s actual risks and needs.
- **Explicit ownership.** Each assignment has a scope, dependencies and acceptance criteria.
- **Independent review.** A fresh Verifier checks the exact candidate and records findings.
- **Human decisions.** Scope changes, creative approvals and acceptance remain with the user.

Multi-agent orchestration commonly focuses on dispatching work. Ostack also defines the records and review gates that connect the work to its original intent. Enforcement depends on the host and the checks actually used.

## Quick install for OpenCode

Install once into your user configuration, then use Ostack in any project. You need Git, Node.js 24+ and OpenCode with a configured model provider. No npm dependency installation is needed.

### Windows PowerShell

```powershell
git clone https://github.com/Goku-py/Ostack.git
cd Ostack
node --version
opencode --version
node pilots/v11-installer/bin/factory.mjs setup --platform opencode --dry-run
```

### Linux or macOS

```sh
git clone https://github.com/Goku-py/Ostack.git
cd Ostack
node --version
opencode --version
node pilots/v11-installer/bin/factory.mjs setup --platform opencode --dry-run
```

If you already cloned Ostack, run `git pull --ff-only` first. If an older installer reports “Release content changed without a version change”, update the clone before retrying.

Review the listed paths and the `plan` hash. Replace `PLAN_SHA256` below with that exact hash to approve the global installation.

```sh
node pilots/v11-installer/bin/factory.mjs setup --platform opencode --approve PLAN_SHA256
node pilots/v11-installer/bin/factory.mjs verify
```

The installer writes the eight agents, 17 skills, `/factory` command and shared runtime to user-level locations. It selects `factory-director` (Lead) as the default primary agent. On Windows the OpenCode configuration is under `%USERPROFILE%\.config\opencode`; on Linux and macOS it is under `$XDG_CONFIG_HOME/opencode` or `~/.config/opencode`. The runtime and rollback records are stored separately in the user state directory. Existing conflicting files or unsupported configuration syntax cause the installer to stop.

If an existing global Factory agent or skill conflicts, the installer stops. To review a backed-up replacement, add `--replace-opencode-conflicts` to both the preview and approved setup commands. The preview lists `opencodeReplacements` and any `defaultConfigRecovery` when a tracked config file is missing; uninstall restores those originals. Other files and conflicting default selections remain protected.

Now open any project directory and run `opencode`. Start a new session if an older session still uses Build. Use the agent selector to check `factory-director`; the other seven agents are subagents. Project files and evidence stay in the active project.


### Ostack state directory

New installs use `%LOCALAPPDATA%\Ostack` on Windows and `$XDG_STATE_HOME/ostack` (or `~/.local/state/ostack`) on Linux and macOS. Existing installations continue to use their recorded legacy state until you approve migration.

Preview `node pilots/v11-installer/bin/factory.mjs migrate --dry-run`, review the source, destination and file changes, then repeat with `--approve PLAN_SHA256` using the displayed plan hash. The migration preserves the legacy directory and records a rollback in the new state directory. For a project installation, add `--project PATH` to both commands. Run `verify` after migration. Keep the legacy directory until verification succeeds.

### Optional MCP configuration

No MCP connection is required. Existing MCP settings are preserved. To add a reviewed HTTPS server, create a local JSON file such as `mcp-spec.json` containing `{"name":"my-docs","url":"https://your-provider.example/mcp"}`, then preview it.

```sh
node pilots/v11-installer/bin/factory.mjs setup --platform opencode --mcp-spec mcp-spec.json --dry-run
```

Review the endpoint, `specSha256` and plan hash. Repeat with `--approve-mcp SPEC_SHA256 --approve PLAN_SHA256` to apply. The installer configures the endpoint; it does not install a server, authenticate or prove connectivity. Global JSONC edits for MCP are refused for manual review. Verify connectivity in OpenCode using your provider's instructions.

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

The repository has operating restrictions on installations and external operations. Browser and web research tools are denied by the current agent permissions, so rendered review may need human involvement. Model quota and host capabilities can also block native delegation.

## The team

| Agent | Responsibility |
| --- | --- |
| [Lead](.opencode/agents/factory-director.md) | Coordinates discovery, assignments and decisions. |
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

Engineering guidance draws on [Lauren Tan’s Pstack](https://github.com/cursor/plugins/tree/main/pstack). See the [upstream license](https://github.com/cursor/plugins/blob/main/pstack/LICENSE) and [third-party notices](THIRD-PARTY-NOTICES.md).

