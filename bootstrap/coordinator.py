"""Interactive Ostack setup. All modifications require explicit approval."""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from .dependencies import dependency_plan, inspect_dependencies, install_dependency, resolve_opencode
from .host import analyze_host
from .mcp_onboarding import onboard_mcp, _jsonc
from .repository import prepare_repository, verify_manifest


def confirm(message, input_fn=input):
    try:
        return input_fn(message + " [y/N] ").strip().lower() in ("y", "yes")
    except (EOFError, KeyboardInterrupt):
        return False


def default_repo(launcher):
    parent = Path(launcher).resolve().parent
    if (parent / "pilots/v11-installer/bin/factory.mjs").is_file():
        return parent
    return Path.home() / "Ostack"


def parse_args(argv=None, launcher=None):
    p = argparse.ArgumentParser(description="Guided Ostack installation for OpenCode")
    p.add_argument("--repo", type=Path, default=default_repo(launcher or sys.argv[0]),
                   help="existing checkout or destination for a new clone")
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--doctor", action="store_true", help="inspect the host without changes")
    mode.add_argument("--dry-run", action="store_true", help="preview without changes or network")
    mode.add_argument("--mcp-only", action="store_true", help="configure optional global MCPs without reinstalling Ostack")
    p.add_argument("--verbose", action="store_true", help="show detailed plans and verification output")
    p.add_argument("--update", action="store_true", help="offer a fast-forward update for an existing checkout")
    p.add_argument("--skip-mcp", action="store_true", help="skip optional MCP onboarding")
    p.add_argument("--mcp-select", help="comma-separated MCP IDs, e.g. playwright,github,context7,firecrawl,markitdown")
    p.add_argument("--home", type=Path, help="isolated installer test home")
    p.add_argument("--replace-opencode-conflicts", action="store_true",
                   help="include backed-up OpenCode replacements in the preview")
    args = p.parse_args(argv)
    args.repo = args.repo.expanduser().absolute()
    if args.home is not None and not args.home.is_absolute():
        p.error("--home must be absolute")
    if args.mcp_only and (args.skip_mcp or args.update or args.replace_opencode_conflicts):
        p.error("--mcp-only cannot be combined with installation/update options")
    if args.mcp_select and (args.doctor or args.dry_run or args.skip_mcp):
        p.error("--mcp-select requires an interactive setup or --mcp-only")
    return args


def show_inventory(host, dependencies):
    print("OSTACK SETUP")
    print("Host:", host["os"], host["os_version"], host["architecture"])
    print("Python:", host["python"])
    print("Home writable:", host["home_writable"], "(advisory)")
    for dep in dependencies:
        print(f'{dep["name"]}: {dep["status"]}' + (f' {dep["version"]}' if dep.get("version") else ""))


def setup_command(repo, home, replace, *options):
    cmd = [sys.executable, str(repo / "install.py"), *options]
    if home:
        cmd += ["--home", str(home)]
    if replace:
        cmd.append("--replace-opencode-conflicts")
    return cmd


def preview_setup(repo, home=None, replace=False):
    result = subprocess.run(setup_command(repo, home, replace, "--dry-run"),
                            cwd=repo, capture_output=True, encoding="utf-8", errors="replace", check=False)
    if result.stderr:
        print(result.stderr, file=sys.stderr, end="")
    if result.returncode:
        raise RuntimeError("Setup preview failed; no installation was requested.")
    try:
        plan = json.loads(result.stdout)
    except ValueError as exc:
        raise RuntimeError("Installer returned an unreadable preview.") from exc
    return plan


def native_discovery(home=None, run=subprocess.run):
    """Check native agent metadata and effective default without printing config."""
    exe = resolve_opencode()
    if not exe:
        return {"status": "UNSUPPORTED", "reason": "No native OpenCode executable"}
    env = {**os.environ, "OPENCODE_DISABLE_AUTOUPDATE": "true",
           "OPENCODE_DISABLE_TELEMETRY": "true", "OPENCODE_DISABLE_LSP_DOWNLOAD": "true"}
    if home:
        root = Path(home).resolve()
        for key in ("OPENCODE_CONFIG", "OPENCODE_CONFIG_DIR"):
            env.pop(key, None)
        env.update({"HOME": str(root), "USERPROFILE": str(root),
                    "APPDATA": str(root / "AppData/Roaming"),
                    "LOCALAPPDATA": str(root / "AppData/Local"),
                    "XDG_CONFIG_HOME": str(root / ".config"),
                    "XDG_DATA_HOME": str(root / ".local/share"),
                    "XDG_CACHE_HOME": str(root / ".cache"),
                    "XDG_STATE_HOME": str(root / ".local/state")})
    expected = {"lead": "primary", **{
        "factory-" + name: "subagent" for name in
        ("builder", "verifier", "gardener", "research-engineer", "design-engineer",
         "systems-architect", "performance-engineer")}}
    found = {}

    def visit(value):
        if isinstance(value, dict):
            name = value.get("id") or value.get("name")
            if name in expected:
                found[name] = value.get("mode") == expected[name] and not value.get("hidden", False)
            for child in value.values():
                visit(child)
        elif isinstance(value, list):
            for child in value:
                visit(child)

    try:
        results = []
        # Avoid project-local configuration masking a missing global installation.
        with tempfile.TemporaryDirectory(prefix="ostack-discovery-") as unrelated:
            for item in ("agents", "config"):
                result = run([exe, "debug", item, "--standalone"], cwd=unrelated,
                             env=env, capture_output=True, encoding="utf-8", errors="replace",
                             timeout=60, check=False)
                if result.returncode:
                    return {"status": "BLOCKED", "reason": item + " listing failed"}
                results.append(json.loads(result.stdout))
        visit(results[0])
        config = results[1]
        # OpenCode 2.x returns source records, whereas older versions return a
        # resolved object. A source list alone cannot establish the effective default.
        default_ok = isinstance(config, dict) and config.get("default_agent") == "lead"
        default_evidence = "RESOLVED_CONFIG" if isinstance(config, dict) else "UNVERIFIED"
        if isinstance(config, list):
            reported = [item["info"]["default_agent"] for item in config
                        if isinstance(item, dict) and isinstance(item.get("info"), dict)
                        and "default_agent" in item["info"]]
            if reported:
                default_ok = all(value == "lead" for value in reported)
                default_evidence = "SOURCE_INFO" if default_ok else "UNVERIFIED"
            root = Path(home).resolve() if home else Path.home()
            xdg = env.get("XDG_CONFIG_HOME") if os.name != "nt" else None
            base = Path(xdg) if xdg and Path(xdg).is_absolute() else root / ".config"
            targets = [base / "opencode" / name for name in ("opencode.json", "opencode.jsonc")]
            norm = lambda p: os.path.normcase(str(Path(p).resolve()))
            sources = {norm(item["path"]) for item in config if isinstance(item, dict)
                       and isinstance(item.get("path"), str) and Path(item["path"]).is_absolute()}
            for target in targets if not reported else []:
                if norm(target) in sources and target.is_file():
                    data = _jsonc(target.read_text(encoding="utf-8-sig"))
                    default_ok = isinstance(data, dict) and data.get("default_agent") == "lead"
                    default_evidence = "GLOBAL_SOURCE_CONFIG" if default_ok else "UNVERIFIED"
        return {"status": "PASS" if default_ok and all(found.get(k) for k in expected) else "INCOMPLETE",
                "agents": {k: bool(found.get(k)) for k in expected}, "configured_default": default_ok,
                "default_evidence": default_evidence, "tui_selection": "UNVERIFIED"}
    except (OSError, ValueError, TypeError, subprocess.SubprocessError):
        return {"status": "BLOCKED", "reason": "Native output unavailable or unrecognized"}


def main(argv=None, launcher=None):
    args = parse_args(argv, launcher)
    try:
        host = analyze_host(args.home)
        deps = inspect_dependencies()
        show_inventory(host, deps)
        if host["status"] != "READY" or not host["python_supported"]:
            print("Unsupported host or Python version.", file=sys.stderr)
            return 1
        if args.doctor:
            return 0 if all(d["status"] == "READY" for d in deps) else 1
        if args.mcp_only:
            check = verify_manifest(args.repo)
            if check["status"] != "PASS":
                raise RuntimeError("Repository integrity check failed: " + str(check.get("reason", "see manifest")))
            if any(d["status"] != "READY" for d in deps if d["name"] in ("node", "opencode")):
                raise RuntimeError("Node.js and OpenCode must be ready before MCP setup.")
            report = onboard_mcp(args.repo, home=args.home, selected=args.mcp_select)
            if args.verbose:
                print("MCP onboarding summary:", json.dumps(report, indent=2))
            else:
                for entry in report["selections"]:
                    print(entry["id"] + ": " + entry["status"] + "; " + entry["connectivity"])
            return 1 if any(r["status"] in ("BLOCKED", "PLAN_NOT_APPLIED") or
                            r["status"].startswith("MISSING_") for r in report["selections"]) else 0

        missing = [d for d in deps if d["status"] != "READY"]
        if args.dry_run and missing:
            for dep in missing:
                print("Dependency plan:", json.dumps(dependency_plan(dep["name"])))
            print("Setup deferred until dependencies are ready. No changes made.")
            return 1
        for dep in missing:
            plan = dependency_plan(dep["name"])
            print("Dependency plan:", json.dumps(plan))
            if args.home or plan["manual_required"]:
                print("Install or repair this dependency using its official instructions, then rerun.", file=sys.stderr)
                return 1
            if not confirm("Run the displayed dependency installer?"):
                print("Dependency installation declined.", file=sys.stderr)
                return 1
            result = install_dependency(dep["name"], approved=True)
            if result["status"] != "READY":
                print("Dependency needs attention:", result["status"], file=sys.stderr)
                return 1
        if missing and any(d["status"] != "READY" for d in inspect_dependencies()):
            print("Dependencies are not ready. Refresh PATH and rerun.", file=sys.stderr)
            return 1

        repo = args.repo
        if args.dry_run:
            if not (repo / "install.py").is_file():
                print("Repository not present. A normal run will offer to clone to", repo)
                return 0
            check = verify_manifest(repo)
            if check["status"] != "PASS":
                raise RuntimeError("Repository integrity check failed: " + str(check.get("reason", "see manifest")))
            print(json.dumps(preview_setup(repo, args.home, args.replace_opencode_conflicts), indent=2))
            return 0

        if not repo.exists():
            print("Clone destination:", repo)
            if not confirm("Clone https://github.com/Goku-py/Ostack.git?"):
                return 1
            result = prepare_repository(repo, approve_clone=True)
        else:
            if args.update and confirm("Fetch and fast-forward the existing checkout if clean?"):
                result = prepare_repository(repo, approve_update=True)
            else:
                result = prepare_repository(repo)
        if result["status"] not in ("READY", "CLONED", "UPDATED", "REUSED"):
            raise RuntimeError("Repository preparation failed: " + str(result.get("reason", result["status"])))
        check = verify_manifest(repo)
        if check["status"] != "PASS":
            raise RuntimeError("Repository integrity check failed: " + str(check.get("reason", "see manifest")))

        plan = preview_setup(repo, args.home, args.replace_opencode_conflicts)
        if args.verbose:
            print(json.dumps(plan, indent=2))
        else:
            print("Global setup:", "already current" if plan.get("status") == "unchanged"
                  else str(len(plan.get("changes", []))) + " file changes (backed up)")
        if plan.get("status") == "unchanged":
            print("Global setup is already current.")
        else:
            digest = plan.get("plan")
            if not digest or not confirm("Apply this exact installation plan?"):
                print("Installation not applied.")
                return 1
            result = subprocess.run(setup_command(repo, args.home, args.replace_opencode_conflicts,
                                                  "--approve", digest), cwd=repo, check=False,
                                    **({} if args.verbose else {"stdout": subprocess.DEVNULL}))
            if result.returncode:
                raise RuntimeError("Setup did not complete. Review the installer output before retrying.")

        node = shutil.which("node")
        verify = [node, str(repo / "pilots/v11-installer/bin/factory.mjs"), "verify"]
        if args.home:
            verify += ["--home", str(args.home)]
        result = subprocess.run(verify, cwd=repo, check=False,
                                **({} if args.verbose else {"stdout": subprocess.DEVNULL}))
        if result.returncode:
            print("Static verification failed. Review the report and preview rollback.", file=sys.stderr)
            return 1
        if confirm("Run native OpenCode discovery? It may contact configured MCP servers"):
            discovery = native_discovery(args.home)
            print("OpenCode discovery:", json.dumps(discovery, indent=2) if args.verbose
                  else discovery["status"])
        else:
            print("Native discovery: NOT RUN")
        if not args.skip_mcp:
            mcp_report = onboard_mcp(repo, home=args.home, selected=args.mcp_select)
            if args.verbose:
                print("MCP onboarding summary:", json.dumps(mcp_report, indent=2))
            else:
                for entry in mcp_report["selections"]:
                    print(entry["id"] + ": " + entry["status"] + "; " + entry["connectivity"])
        print("Setup finished. Review verification statuses above.")
        print("Open any project directory and run opencode. Use /factory to start.")
        return 0
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
        print("Setup stopped:", exc, file=sys.stderr)
        return 1
