# Software Factory V1.1 installer candidate

This is an isolated development candidate. It does not modify the accepted V1.0-R checkout. Node.js 24 or newer is required. No package dependencies are required by the CLI.

## Bootstrap

The proposed distribution is a locally produced npm tarball and a trusted copy of `bin/bootstrap.mjs`. Obtain the expected SHA-256 through an independent trusted channel. The bootstrap verifies the tarball and requires its digest again as explicit installation approval. It invokes the npm CLI next to Node with offline mode and lifecycle scripts disabled. It never installs Node or npm.

From the standalone installer directory, an authorized packager can prepare a tarball with

    npm pack --offline --ignore-scripts

This is a packaging instruction, and no package has been published. Record the resulting tarball digest through a trusted channel. The following commands describe an approved installation into a chosen absolute prefix. Substitute the verified digest and local paths.

Windows PowerShell

    node bin/bootstrap.mjs C:\\packages\\ostack-cli-1.1.1.tgz SHA256 C:\\Users\\me\\factory-cli SHA256

Linux and macOS

    node bin/bootstrap.mjs /local/ostack-cli-1.1.1.tgz SHA256 "$HOME/.local/factory-cli" SHA256

The executable is placed in the prefix on Windows and prefix/bin on Unix. Add that directory to PATH using your normal shell configuration process after reviewing the change. The bootstrap does not edit shell profiles. A Node installation whose npm CLI cannot be found next to Node requires an independently reviewed manual npm invocation. Installing the CLI and configuring the coding platforms are separate approvals.

## Commands

    factory doctor --json
    factory setup --platform codex,claude,opencode --profile core --dry-run
    factory setup --platform codex,claude,opencode --profile core
    factory init --project /absolute/project --platform codex --dry-run
    factory sync --version-pin 1.1.1 --dry-run
    factory verify
    factory verify --native --approve-native
    factory uninstall --dry-run
    factory rollback --dry-run

The second setup invocation prints a plan hash. Review all paths and hashes, then repeat with `--approve PLAN_SHA256`. The same approval process applies to init, sync, uninstall and rollback. A changed plan needs fresh approval. Use `--project PATH` with sync, verify, uninstall or rollback to operate on a project installation. The default scope is the current user's platform configuration. The `--home` option redirects installer paths for isolated tests. It does not sandbox native executables.

Profiles are core, full, design and integration. A reference snapshot is installed under the Factory state directory and wrappers point to that snapshot. The snapshot includes canonical procedures and a baseline policy copy. It excludes historical evidence and removes private provenance links from the verification skill. Links to omitted tools, templates and host procedures identify their original checkout paths. Use an authorized original Factory workspace for those operations. If it is unavailable, report the capability as blocked and request independent human review where required. Installing instructions grants no permissions or agent dispatch authority.

For OpenCode, `factory-director` is installed as the primary and selected by `default_agent`; its description and instructions call the human-facing role **Lead**. The native selector still identifies it as `factory-director`: a separately displayed name under the same native ID has not been established in the observed schema. All 8 verified agents (Lead, Builder, Verifier, Gardener, and 4 advisory specialists), the `/factory` command, and a read-only shared runtime snapshot (`opencode-runtime/` under the installer state directory) are installed. Global setup installs all 17 skill wrappers (9 core + 8 Pstack); project-local `init`/`sync` installs the profile's core skills plus all 8 Pstack wrappers. Installed OpenCode wrappers keep each project's implementation, approved scope, and `evidence/observations/<run>/...` separate while resolving canonical references and helper commands to the shared runtime.

## Versions and offline archives

    node bin/pack-release.mjs NEW_RELEASE_FILE
    factory sync --archive RELEASE_FILE --sha256 TRUSTED_SHA256 --version-pin X.Y.Z --dry-run

The release format contains a fixed set of content members, individual hashes and a version. The archive digest must be independently trusted. The layout is constrained to the installed CLI's supported reference names. A different version requires a matching verified archive. No network download occurs. An explicit version pin changes the installed version only after plan approval. The previous transaction can be reversed with rollback. Rollback refuses to replace files changed since the transaction. Interrupted transactions can be recovered with `factory rollback --approve recover` after the original process has stopped. Inspect the pending state first.

## MCP

    factory setup --platform claude --needs browser,github --dry-run
    factory setup --platform claude --mcp-spec /local/server.json --dry-run

A supported specification has exactly two fields, for example `{"name":"factory-docs","url":"https://example.org/mcp"}`. It must use HTTPS without credentials, query strings or fragments. The preview shows the endpoint and specification digest. Repeat with `--approve-mcp SPEC_SHA256` and the reviewed plan approval. The catalogue contains unverified leads. Review official provider instructions, permissions, dependencies, costs, and authentication requirements before choosing a server. This candidate supports remote configuration only. It does not install MCP servers or authenticate accounts. Existing names are never adopted or overwritten.

OpenCode configuration defaults to the V2 `mcp.servers` schema. Use `--mcp-schema v1` only for a runtime known to support that schema. JSONC with comments is refused for edits. Claude uses its user MCP file and project .mcp.json for project scope. Codex adds a bounded TOML block. Conflicts require manual resolution. Native connectivity checks can expose data and use existing authentication. `verify --native --approve-native --connect-mcp claude --approve-connect` attempts a named managed Claude MCP status check. Other runtimes require manual verification. A status that does not establish connection is reported as unconfirmed. HTTPS-only validation remains in force; the isolated native regression fixture alone constructs an HTTP loopback entry directly without going through installer input.

## Existing global OpenCode files

Setup stops on existing or modified managed agents and skills. After reviewing your files, use `--replace-opencode-conflicts` on both the preview and approved command to back up and replace only generated global OpenCode agent, skill and command paths. The preview lists `opencodeReplacements` and any `defaultConfigRecovery` when a tracked config file is missing. Uninstall restores the originals; rollback restores the previous transaction. Other defaults and configuration conflicts still require manual resolution.


### Ostack state directory

New installs use `%LOCALAPPDATA%\Ostack` on Windows and `$XDG_STATE_HOME/ostack` (or `~/.local/state/ostack`) on Linux and macOS. Existing installations continue to use their recorded legacy state until you approve migration.

Preview `node pilots/v11-installer/bin/factory.mjs migrate --dry-run`, review the source, destination and file changes, then repeat with `--approve PLAN_SHA256` using the displayed plan hash. The migration preserves the legacy directory and records a rollback in the new state directory. For a project installation, add `--project PATH` to both commands. Run `verify` after migration. Keep the legacy directory until verification succeeds.

## Safety and verification

Global OpenCode setup uses the existing `opencode.jsonc` when it is the sole
configuration file. The installer accepts strict JSON in either filename,
preserves existing text when adding the default, and restores the original bytes
on rollback. It refuses comments, trailing commas, duplicate keys, symlinks,
conflicting files, and unowned default selections. Resolve these manually
before retrying. Project configuration remains in `opencode.json`.
MCP edits in an existing global JSONC file require separate manual review.

Plans do not write files. Managed content is tracked by hash. Existing unrelated files and settings are preserved, and modified managed files cause a conflict. JSON settings are structurally preserved and may be reformatted. Symlink paths are refused. Changes use a journal, backups in transaction history, a process lock and atomic per-file replacement. The journal and backups may contain existing sensitive configuration. Protect the Factory state directory and review its platform access controls. Unix mode bits are set on newly created files and directories. Windows access inherits the user's directory ACLs. This is a trusted-local tool and does not provide race-free isolation or authenticated approval.

Static verification checks managed hashes and configured MCP entries. Native verification attempts agent listing for supported executables. Codex and Windows command shims currently require manual agent inspection. Skill discovery must be confirmed in each runtime's skill selector. Native version detection does not execute Windows command shims. MCP configuration validity does not prove connectivity. Native commands can be blocked by runtime policy. Do not infer a pass from an unsupported check.

## Tests and CI

From the Factory project root run

    node --test pilots/v11-installer/checks/installer.test.mjs

Tests create and remove isolated homes under the candidate's checks directory. They do not install software or access real global configuration. The OS matrix workflow under .github/workflows is ready for use when this directory is the root of an authorized CI repository. In the current nested checkout it is a template and is not automatically activated. Enabling CI at the repository root requires separate authorization. Windows, Linux and macOS jobs run the same isolated tests. Native runtime tests require separately provisioned environments and approval. Report any unavailable OS or runtime as untested.

