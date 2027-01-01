"""Interactive MCP planning. Only reviewed recipes reach the global transaction."""
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import tempfile

from . import mcp_onboarding as core


def check_global_target(home=None, env=None):
    """Refuse overrides that could hide the global configuration we would write."""
    env = os.environ if env is None else env
    root = Path(home) if home is not None else Path.home()
    xdg = env.get("XDG_CONFIG_HOME") if os.name != "nt" else None
    base = Path(xdg) if xdg and Path(xdg).is_absolute() else root / ".config"
    directory = base / "opencode"
    files = [directory / "opencode.json", directory / "opencode.jsonc"]
    existing = [file for file in files if file.exists()]
    if len(existing) > 1:
        raise ValueError("Conflicting global OpenCode configuration files. Resolve the conflict before onboarding.")
    target = existing[0] if existing else files[0]
    for name, expected in (("OPENCODE_CONFIG_DIR", directory), ("OPENCODE_CONFIG", target)):
        value = env.get(name)
        if value and (not Path(value).is_absolute() or
                      os.path.normcase(str(Path(value).resolve())) != os.path.normcase(str(expected.resolve()))):
            raise ValueError(f"{name} overrides the standard global OpenCode configuration. "
                             f"Unset {name} or point it to {expected}, then retry.")


def yes(prompt, input_fn):
    try:
        return input_fn(prompt + " [y/N] ").strip().lower() in ("y", "yes")
    except (EOFError, KeyboardInterrupt):
        return False


def provider_spec(candidate, input_fn=input, output=print, which=shutil.which):
    """Return a validated spec and its auth method, or a specific blocked reason."""
    key = candidate["id"]
    if key in core.LOCAL_RECIPES:
        recipe = core.LOCAL_RECIPES[key]
        runner = recipe["runner"]
        output("Local launch: " + " ".join(recipe["command"]))
        output("First launch may download the pinned package and its dependencies.")
        if not which(runner):
            output("Missing " + runner + ". Install it using its official instructions, then retry.")
            output("https://docs.astral.sh/uv/getting-started/installation/" if runner == "uvx"
                   else "https://nodejs.org/en/download")
            return None, "MISSING_" + runner.upper()
        return {"name": recipe["name"], "local": recipe["name"]}, "none"
    if key in core.ENV_PROVIDERS:
        default = "2" if key == "github" else "1"
        output("Authentication options: 1 OAuth, 2 " +
               ("GitHub personal access token via environment (recommended)" if key == "github" else "API key via environment") +
               (", 3 limited keyless access" if key == "firecrawl" else ""))
        if key == "github":
            output("GitHub's MCP auth server may not support OpenCode dynamic client registration. Use a fine-grained PAT if OAuth fails.")
        try:
            mode = input_fn("Authentication [" + default + "]: ").strip() or default
        except (EOFError, KeyboardInterrupt):
            return None, "CANCELLED"
        if mode == "2":
            url, variable = core.ENV_PROVIDERS[key]
            return {"name": key, "url": url, "auth": {"env": variable}}, "env:" + variable
        if mode == "3" and key == "firecrawl":
            return {"name": key, "url": core.ENV_PROVIDERS[key][0]}, "keyless"
        if mode != "1":
            return None, "INVALID_AUTH_CHOICE"
    if candidate.get("url"):
        return {"name": key, "url": candidate["url"]}, "oauth"
    output("No reviewed automatic recipe. Consult the official source and supply a reviewed")
    output("HTTPS spec (name and url only), or press Enter to skip. Local/custom commands need manual review.")
    try:
        path = input_fn("Local spec JSON path: ").strip()
    except (EOFError, KeyboardInterrupt):
        return None, "CANCELLED"
    if not path:
        return None, "SKIPPED"
    return core._spec(path), "unverified"


def github_scope_guidance(output=print):
    """Explain Windows scope conflicts without exposing credential values."""
    status = core.github_environment_status()
    if status["user_shadows_machine"]:
        output("Windows User and Machine GitHub tokens differ; User overrides Machine. "
               "Keep the intended value and remove or update a stale User override yourself.")
    if status["process_matches"] is False:
        output("This terminal's GitHub token differs from the effective persisted value. "
               "Open a fresh terminal or refresh the intended value before restarting OpenCode.")
    elif status["status"] == "UNAVAILABLE":
        output("Windows token scopes could not be checked; use a fresh terminal with the intended token.")
    return status


def auth_instructions(name, method, output=print):
    if method == "oauth":
        output("To sign in, run: opencode mcp auth " + name)
        output("Alternatively open OpenCode, run /mcps, select the server and sign in.")
    elif method.startswith("env:"):
        variable = method[4:]
        label = "GitHub PAT" if name == "github" else "API key"
        output("Set the key locally, then launch OpenCode from the same terminal.")
        output("PowerShell 7: $env:" + variable + ' = (Read-Host -MaskInput "' + label + '").Trim()')
        output("Bash: read -rs -p '" + label + ": ' " + variable + "; export " + variable + "; echo")
        output("Key present in this process: " + ("yes" if os.environ.get(variable) else "no"))
        output("Never paste the key into chat or commit it.")
        if name == "github":
            output("GitHub HTTP 400 / badly formatted header: the service may lack the PAT. "
                   "HTTP 401 / needs_auth: GitHub rejected the credential; check expiry, "
                   "revocation, repository access and organization approval.")
            output("Validate the PAT locally without printing it. Use a least-privilege "
                   "fine-grained PAT with access to the required repositories.")
            github_scope_guidance(output)
            output("After finishing other OpenCode sessions, run opencode service stop; "
                   "opencode service start; opencode mcp list in the terminal containing the intended PAT.")
    elif method == "none":
        output("No API key required for this local server.")
    elif method == "keyless":
        output("Firecrawl keyless access is limited. Some tools require OAuth or an API key.")
    else:
        output("Follow the provider's authentication instructions; OpenCode OAuth may not be supported.")


def restart_service_with_consent(input_fn=input, output=print, run=subprocess.run):
    """Restart only after approval, inheriting the caller's existing token."""
    scope = github_scope_guidance(output)
    if scope["process_matches"] is False:
        return "STALE_PROCESS_ENVIRONMENT"
    token = os.environ.get("GITHUB_PERSONAL_ACCESS_TOKEN", "")
    if not token.strip():
        return "TOKEN_NOT_PRESENT"
    if token != token.strip() or any(char.isspace() for char in token):
        output("GitHub PAT contains whitespace. Re-enter it using the secure command.")
        return "INVALID_TOKEN_FORMAT"
    output("Restarting the shared OpenCode service may interrupt other OpenCode sessions.")
    if not yes("Stop and start the shared service from this terminal?", input_fn):
        return "SKIPPED"
    executable = core.opencode_executable()
    if not executable:
        return "UNAVAILABLE"
    try:
        for action in ("stop", "start"):
            result = run([str(executable), "service", action], capture_output=True,
                         encoding="utf-8", errors="replace", timeout=60, check=False)
            if result.returncode:
                return "FAILED_" + action.upper()
        return "RESTARTED"
    except (OSError, subprocess.SubprocessError):
        return "RESTART_FAILED"


def onboard(repo, home=None, project=None, input_fn=input, output=print, selected=None):
    """Configure global servers after review. No secret values are accepted or printed."""
    check_global_target(home)
    existing = core.inventory(home, project)
    for item in existing:
        output(f"Existing MCP: {item['name'] or '(unreadable)'}")
    if not existing:
        output("No existing MCPs found.")
    candidates = core.catalogue(repo)
    if selected is None:
        chosen = core.select(candidates, input_fn, output)
    else:
        aliases = {"playwright": "browser"}
        by_id = {c["id"]: c for c in candidates}
        ids = list(dict.fromkeys(aliases.get(key.strip(), key.strip()) for key in selected.split(",")))
        if not ids or any(key not in by_id for key in ids):
            raise ValueError("Unknown MCP selection. Use the interactive list for available IDs.")
        chosen = [by_id[key] for key in ids]
        output("Requested MCPs: " + ", ".join(c["name"] for c in chosen))
    results, pending = [], []
    for candidate in chosen:
        key = candidate["id"]
        output(candidate["name"] + " - " + candidate["permissions"])
        try:
            spec, method = provider_spec(candidate, input_fn, output)
            if not spec:
                results.append({"id": key, "status": method, "connectivity": "NOT_RUN"})
                continue
            core._validate_spec(spec)
            pending.append((key, spec, method))
        except (ValueError, KeyError, OSError, subprocess.SubprocessError):
            output("Invalid or unavailable specification.")
            results.append({"id": key, "status": "BLOCKED", "connectivity": "NOT_RUN"})
    if not pending:
        return {"configured_inventory": existing, "selections": results}
    specs = [spec for _, spec, _ in pending]
    status = "BLOCKED"
    try:
        with tempfile.TemporaryDirectory(prefix="ostack-mcp-", ignore_cleanup_errors=True) as tmp:
            batch = Path(tmp) / "specs.json"
            batch.write_text(json.dumps(specs), encoding="utf-8")
            plan = core.preview_specs(repo, batch, home)
            for _, spec, method in pending:
                output("Review " + spec["name"] + " - " +
                       (spec.get("url") or " ".join(core.LOCAL_RECIPES[
                           "browser" if spec.get("local") == "playwright" else "markitdown"]["command"])) +
                       " (" + method + ")")
            if plan.get("unchanged"):
                status = "UNCHANGED"
            else:
                output("Global MCP configuration will be updated with a backup.")
                if yes("Apply these global configuration changes?", input_fn):
                    status = core.apply_specs(repo, batch, plan["spec_sha256"], plan["plan"], home)
                else:
                    status = "SKIPPED"
    except (ValueError, KeyError, OSError, RuntimeError, subprocess.SubprocessError):
        output("MCP configuration was blocked. Check existing configuration and ownership.")
    for key, spec, method in pending:
        entry = {"id": key, "name": spec["name"], "status": status, "connectivity": "NOT_RUN"}
        results.append(entry)
        if status not in ("APPLIED", "UNCHANGED"):
            continue
        auth_instructions(spec["name"], method, output)
        if key == "github" and method == "env:GITHUB_PERSONAL_ACCESS_TOKEN" and home is None:
            restart = restart_service_with_consent(input_fn, output)
            output("Shared OpenCode service: " + restart)
            if restart in ("FAILED_START", "RESTART_FAILED"):
                output("Check opencode service status and start it from the terminal containing the PAT.")
        if method == "oauth" and home is None:
            output("Browser sign-in can grant account access.")
            if yes("Start OAuth for " + spec["name"] + " now?", input_fn):
                try:
                    # Interactive OpenCode can retain Windows file handles. Use the home
                    # directory rather than a temporary directory that must be removed.
                    entry["authentication"] = core.authenticate_opencode(spec["name"], Path.home())
                except (OSError, RuntimeError, subprocess.SubprocessError):
                    entry["authentication"] = "FAILED"
                output("Authentication: " + entry["authentication"])
                if entry["authentication"] != "COMPLETED" and key == "github":
                    output("GitHub OAuth may require unsupported dynamic client registration. Re-run --mcp-only and select GitHub PAT authentication.")
    if status in ("APPLIED", "UNCHANGED") and home is None:
        output("A native check may contact all configured servers and launch local packages.")
        if yes("Check OpenCode connections now?", input_fn):
            try:
                with tempfile.TemporaryDirectory(prefix="ostack-mcp-probe-", ignore_cleanup_errors=True) as unrelated:
                    observed = core.verify_opencode(core.opencode_executable(), unrelated,
                                                    expected=[s["name"] for s in specs])
            except (OSError, RuntimeError, subprocess.SubprocessError):
                observed = {"status": "UNVERIFIED", "servers": {}}
            for entry in results:
                if entry.get("name") and entry["status"] in ("APPLIED", "UNCHANGED"):
                    entry["connectivity"] = observed["servers"].get(entry["name"], "UNVERIFIED")
            output("Native probe: " + observed["status"])
    for entry in results:
        output(entry["id"] + ": " + entry["status"] + "; connection " + entry["connectivity"])
    return {"configured_inventory": existing, "selections": results}
