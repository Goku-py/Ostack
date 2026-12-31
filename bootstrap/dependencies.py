"""Dependency inspection and explicitly approved installation plans."""

import os
import platform
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path


NAMES = ("git", "node", "opencode")
NODE_MINIMUM = 24
OPENCODE_VERSION = "2.7.0"
VERSION = re.compile(r"(?<![\w.])v?(\d+)\.(\d+)(?:\.(\d+))?")


def _native_opencode(shim):
    """Resolve the known npm package's native executable without executing a shim."""
    path = Path(shim)
    if path.name.lower() not in ("opencode.cmd", "opencode.bat", "opencode.ps1"):
        return None
    package = path.parent / "node_modules" / "@opencode" / "cli"
    binary = package / "bin" / "opencode.exe"
    try:
        metadata = json.loads((package / "package.json").read_text(encoding="utf-8"))
        if metadata.get("name") == "@opencode/cli" and binary.is_file():
            return str(binary)
    except (OSError, ValueError, AttributeError):
        pass
    return None


def resolve_opencode():
    """Resolve a native executable without invoking Windows command shims."""
    exe = (shutil.which("opencode.exe") if os.name == "nt" else None) or shutil.which("opencode")
    if exe and os.name == "nt" and Path(exe).suffix.lower() in (".cmd", ".bat", ".ps1"):
        return _native_opencode(exe)
    return exe


def inspect_dependency(name):
    """Probe a known executable without invoking a shell or installing anything."""
    if name not in NAMES:
        raise ValueError("Unknown dependency")
    exe = shutil.which(name)
    result = {"name": name, "status": "MISSING", "path": exe, "version": None}
    if not exe:
        return result
    # Windows batch files can be interpreted by a shell even with shell=False.
    if os.name == "nt" and Path(exe).suffix.lower() in (".cmd", ".bat", ".ps1"):
        native = _native_opencode(exe) if name == "opencode" else None
        if not native:
            return {**result, "status": "PROBE_UNSUPPORTED", "reason": "Windows command shim; check its version manually"}
        exe = native
        result["path"] = exe
    try:
        env = {**os.environ}
        if name == "opencode":
            # Even --version can initialize OpenCode's user log directory.
            # Redirect its state so a read-only preflight cannot alter the real home.
            with tempfile.TemporaryDirectory(prefix="ostack-opencode-probe-") as temp:
                home = Path(temp)
                for key in ("OPENCODE_CONFIG", "OPENCODE_CONFIG_DIR", "OPENCODE_PASSWORD"):
                    env.pop(key, None)
                env.update({"HOME": temp, "USERPROFILE": temp,
                            "APPDATA": str(home / "AppData" / "Roaming"),
                            "LOCALAPPDATA": str(home / "AppData" / "Local"),
                            "XDG_CONFIG_HOME": str(home / ".config"),
                            "XDG_DATA_HOME": str(home / ".local" / "share"),
                            "XDG_CACHE_HOME": str(home / ".cache"),
                            "XDG_STATE_HOME": str(home / ".local" / "state"),
                            "OPENCODE_DISABLE_AUTOUPDATE": "true",
                            "OPENCODE_DISABLE_TELEMETRY": "true",
                            "OPENCODE_DISABLE_LSP_DOWNLOAD": "true"})
                proc = subprocess.run([exe, "--version"], capture_output=True, encoding="utf-8",
                                      errors="replace", timeout=10, check=False, env=env)
        else:
            proc = subprocess.run([exe, "--version"], capture_output=True, encoding="utf-8",
                                  errors="replace", timeout=10, check=False, env=env)
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {**result, "status": "PROBE_FAILED", "reason": type(exc).__name__}
    match = VERSION.search(proc.stdout)
    if proc.returncode or not match:
        return {**result, "status": "PROBE_FAILED", "reason": "Version command failed or returned an unrecognized version"}
    version = ".".join(part for part in match.groups() if part is not None)
    status = "OUTDATED" if name == "node" and int(match.group(1)) < NODE_MINIMUM else "READY"
    return {**result, "status": status, "version": version}


def inspect_dependencies():
    return [inspect_dependency(name) for name in NAMES]


def _npm_cli():
    """Find npm's JS entry point next to Node; never run npm command shims."""
    node = shutil.which("node")
    if not node or (os.name == "nt" and Path(node).suffix.lower() in (".cmd", ".bat", ".ps1")):
        return None
    node_path = Path(node).absolute()
    for parent in (node_path.parent, node_path.resolve().parent):
        for candidate in (parent / "node_modules" / "npm" / "bin" / "npm-cli.js",
                          parent.parent / "lib" / "node_modules" / "npm" / "bin" / "npm-cli.js",
                          parent.parent / "share" / "nodejs" / "npm" / "bin" / "npm-cli.js"):
            if candidate.is_file():
                return str(node_path), str(candidate)
    return None


def dependency_plan(name, system=None):
    """Return a reviewable plan. Unsupported managers require manual installation."""
    if name not in NAMES:
        raise ValueError("Unknown dependency")
    system = system or platform.system()
    command = None
    if system == "Windows" and shutil.which("winget"):
        packages = {"git": "Git.Git", "node": "OpenJS.NodeJS.LTS"}
        if name in packages:
            command = ["winget", "install", "--id", packages[name], "--exact", "--scope", "user"]
    elif system == "Darwin" and shutil.which("brew"):
        packages = {"git": "git", "node": "node@24"}
        if name in packages:
            command = ["brew", "install", packages[name]]
    npm = _npm_cli() if name == "opencode" else None
    if npm:
        command = [*npm, "install", "--global", "@opencode/cli@" + OPENCODE_VERSION,
                   "--registry=https://registry.npmjs.org/", "--no-audit", "--no-fund"]
    # Linux system package managers often need root. Do not invoke sudo.
    sources = {"git": "https://git-scm.com/downloads",
               "node": "https://nodejs.org/en/download",
               "opencode": "https://opencode.ai/docs/installation/"}
    note = "Review the source, installer permissions and version; recheck PATH after installation."
    if name == "opencode" and npm:
        note = ("Downloads the pinned npm package and runs its lifecycle scripts. "
                "Writes to npm's global prefix, which may require permissions. No elevation is requested by Ostack.")
    return {"name": name, "system": system, "command": command,
            "source": sources[name], "approval_required": True,
            "manual_required": command is None,
            "note": note}


def install_dependency(name, *, approved=False, system=None):
    """Run only the fixed reviewed command after explicit approval. Never elevate."""
    plan = dependency_plan(name, system)
    if approved is not True:
        return {"status": "APPROVAL_REQUIRED", "plan": plan}
    if not plan["command"]:
        return {"status": "MANUAL_REQUIRED", "plan": plan}
    exe = shutil.which(plan["command"][0])
    if not exe or (os.name == "nt" and Path(exe).suffix.lower() in (".cmd", ".bat")):
        return {"status": "MANUAL_REQUIRED", "plan": plan}
    try:
        proc = subprocess.run([exe, *plan["command"][1:]], check=False)
    except OSError as exc:
        return {"status": "FAILED", "reason": type(exc).__name__, "plan": plan}
    if proc.returncode:
        return {"status": "FAILED", "exit_code": proc.returncode, "plan": plan}
    probe = inspect_dependency(name)
    return {"status": "READY" if probe["status"] == "READY" else "RECHECK_REQUIRED",
            "dependency": probe, "plan": plan}
