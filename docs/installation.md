# Guided installation

The standalone [install-ostack.py](../install-ostack.py) guides host inspection, dependency preparation, checkout, global OpenCode setup, verification and optional MCP onboarding. Python 3.10+ is required to start it. The existing Node.js 24+ transaction engine manages the actual Ostack files.

## Run

From a trusted copy of the standalone file, run `py -3 install-ostack.py` on Windows or `python3 install-ostack.py` on Linux and macOS. If the script is already in a checkout, it reuses that checkout. Otherwise the default destination is `~/Ostack`. Use `--repo PATH` to select a different destination.

`--doctor` inspects the host without installing. `--dry-run` previews local setup without cloning or installing. `--update` offers a fast-forward update to a clean checkout. `--skip-mcp` skips optional onboarding. The launcher displays each dependency plan and the global file plan for approval. Some platforms require manual dependency installation. Refresh PATH and rerun if a newly installed tool is not visible.

## Global setup

The installer writes the eight OpenCode agents, 17 skill wrappers, command and runtime to user-level locations. It selects `lead` as the primary agent. Existing configurations and custom skills are preserved unless a supported replacement is explicitly reviewed. The transaction engine records backups and supports rollback.

The installer runs static verification and offers a native discovery check. A native listing does not establish that delegation or a model-driven skill invocation occurred. Open a new OpenCode session in an unrelated project and check the default and skill selector. Use the [OpenCode guide](../adapters/opencode/README.md) for host-specific limits.

## Optional MCPs

Select integrations during setup or skip them. To configure MCPs later without reinstalling Ostack, run the following from the trusted checkout.

```powershell
py -3 install-ostack.py --mcp-only
py -3 install-ostack.py --mcp-only --mcp-select playwright,github,context7,firecrawl,markitdown
```

On Linux and macOS use `python3` instead of `py -3`. The second command supplies the selections; configuration, authentication and connection checks still require separate review. The existing OpenCode Ostack installation is required.

| Integration | Setup | Authentication |
| --- | --- | --- |
| Playwright | Local pinned npm package via `npx` | None; browser components may need installation |
| GitHub | Hosted MCP | `GITHUB_PERSONAL_ACCESS_TOKEN` (recommended), or optional OAuth |
| Context7 | Hosted MCP | OAuth or `CONTEXT7_API_KEY` |
| Firecrawl | Hosted MCP | OAuth, `FIRECRAWL_API_KEY`, or limited keyless access |
| MarkItDown | Local pinned Python package via `uvx` | None |

GitHub's hosted MCP may reject OpenCode OAuth with “does not support dynamic client registration.” Prefer a fine-grained personal access token with only the repository permissions you need. Create it at https://github.com/settings/personal-access-tokens and set `GITHUB_PERSONAL_ACCESS_TOKEN` securely in the terminal before launching OpenCode. In PowerShell 7 use `$env:GITHUB_PERSONAL_ACCESS_TOKEN = (Read-Host -MaskInput "GitHub token").Trim()`. In Bash use `read -rs GITHUB_PERSONAL_ACCESS_TOKEN; export GITHUB_PERSONAL_ACCESS_TOKEN; echo`. If GitHub was previously configured for OAuth, rerun `install-ostack.py --mcp-only --mcp-select github` and choose the token option. Restart OpenCode from the same terminal and opt into the connection check. Token presence alone does not establish connectivity.

### GitHub HTTP 401 or needs_auth

A 401 means the endpoint rejected or did not receive acceptable credentials.
Check that GitHub is configured for PAT authentication (`oauth: false` and
`Bearer {env:GITHUB_PERSONAL_ACCESS_TOKEN}`), then check the effective token.
A valid token can still lack access to a particular repository. Permission or
organization approval problems may also produce 403 or 404 responses.

On Windows, a User-scope variable normally overrides the same Machine-scope
variable when a new environment is built. Existing terminals and OpenCode
services retain their inherited process environment. Changing a persisted
variable does not refresh them. Check for a conflict without displaying values

```powershell
$userPat = [Environment]::GetEnvironmentVariable("GITHUB_PERSONAL_ACCESS_TOKEN", "User")
$machinePat = [Environment]::GetEnvironmentVariable("GITHUB_PERSONAL_ACCESS_TOKEN", "Machine")
"User and Machine differ: " + ([bool]$userPat -and [bool]$machinePat -and $userPat -cne $machinePat)
Remove-Variable userPat, machinePat
```

Choose the intended credential. Prefer a fine-grained PAT with access only to
the required repositories and mandatory Metadata read. Add Contents, Pull
requests, Issues, Actions, Workflows or Administration permissions only when
the specific operation needs them. Obtain any required organization approval.
Create or rotate it at https://github.com/settings/personal-access-tokens.

Validate the current process token without printing it. This checks GitHub
REST authentication only, not MCP connectivity or repository permissions.

```powershell
if ([string]::IsNullOrWhiteSpace($env:GITHUB_PERSONAL_ACCESS_TOKEN)) {
    "PAT missing in this process"
} else {
    try {
        $r = Invoke-WebRequest -Uri "https://api.github.com/user" -Headers @{
            Authorization = "Bearer $env:GITHUB_PERSONAL_ACCESS_TOKEN"
            "User-Agent" = "Ostack-Diagnostic"
        } -SkipHttpErrorCheck -MaximumRedirection 0
        "GitHub API HTTP " + [int]$r.StatusCode
        Remove-Variable r
    } catch {
        "GitHub API check failed (network or request error)"
    }
}
```

PowerShell 7 is required for the example. HTTP 200 validates the token for
this endpoint. HTTP 401 means it was rejected. Check expiry, revocation and
copying before rotating it. Avoid repeated failed attempts.

After closing active OpenCode sessions, refresh the process environment from
the intended scope and restart. If the Machine value is specifically the one
you intend to use, run

```powershell
$machinePat = [Environment]::GetEnvironmentVariable("GITHUB_PERSONAL_ACCESS_TOKEN", "Machine")
if ([string]::IsNullOrWhiteSpace($machinePat)) { throw "Machine PAT is missing" }
$env:GITHUB_PERSONAL_ACCESS_TOKEN = $machinePat
Remove-Variable machinePat
opencode service stop
opencode service start
opencode mcp list
```

For a User-scope token, substitute `"User"` for `"Machine"`, or securely
enter a token in the current terminal. This changes the current process only.
The installer conservatively declines an automatic restart if the process
value differs from the effective persisted value. In that case, reconcile
the scopes or restart manually from the terminal with the intended token
after closing active sessions. Resolve an unwanted persisted override through Windows environment settings
only after confirming which credential should remain. Never print or share
tokens or resolved Authorization headers.

### GitHub HTTP 400 after a valid PAT

If GitHub reports `Authorization header is badly formatted` while the PAT
works with the GitHub API, the shared OpenCode service may have started
before the environment variable was set. Finish active OpenCode work and
close its windows. In the same terminal where the PAT is set, run

```powershell
opencode service stop
opencode service start
opencode mcp list
```

First set the PAT in the same terminal. A successful GitHub API token check
only validates the token in that process. It does not establish which environment
the OpenCode service uses. If the error persists, check that the managed GitHub
entry uses `oauth: false` and an Authorization header of
`Bearer {env:GITHUB_PERSONAL_ACCESS_TOKEN}`, with no literal token. Do not
print the resolved header. If the service still fails after a restart, the
cause is unconfirmed; check the OpenCode version and GitHub token permissions.

The installer can offer to stop and start the shared service when the
GitHub PAT is present in its process. Approve only after finishing other
OpenCode sessions, since restarting can interrupt them. If the token was
set after the installer started, rerun MCP onboarding from that terminal.
If the error persists, check `opencode mcp list --standalone` and review
local logs privately. Keep tokens and resolved headers private.

The local recipes download packages and dependencies on first launch. Install missing `npx` or `uvx` using the linked official instructions, then rerun onboarding. Ostack does not silently install system packages. Review the displayed endpoints, commands, access and transaction before approving a batch. Existing MCPs and unrelated settings are preserved. Unsupported custom integrations require a reviewed HTTPS spec; other transports need manual provider-specific setup.

For OAuth, the installer prints `opencode mcp auth NAME` and can start it with permission. For an API-key option, set the indicated environment variable securely before starting OpenCode from that terminal. For example, in PowerShell 7 use `$env:FIRECRAWL_API_KEY = Read-Host -MaskInput "API key"`. The configuration contains an environment reference, never the key. On Linux/macOS in Bash use `read -rs FIRECRAWL_API_KEY; export FIRECRAWL_API_KEY; echo`. Check the installer output for the corresponding variable and command.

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
