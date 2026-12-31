"""Guided, optional OpenCode MCP setup. Never collect credentials or infer connectivity."""
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.parse import urlsplit
from .dependencies import resolve_opencode


CUSTOM = {"id": "custom", "name": "Custom MCP", "need": "User-selected integration",
          "source": "", "permissions": "Review the provider's documentation",
          "dependencies": "Provider-specific"}
EXTRA_LEADS = [
    {"id": "context7", "name": "Context7", "need": "Library documentation",
     "source": "https://github.com/upstash/context7", "permissions": "Documentation queries",
     "dependencies": "Review current provider setup and authentication"},
    {"id": "firecrawl", "name": "Firecrawl", "need": "Web research",
     "source": "https://github.com/firecrawl/firecrawl-mcp-server", "permissions": "Web access",
     "dependencies": "Review provider account, usage limits and authentication"},
    {"id": "sentry", "name": "Sentry", "need": "Error monitoring",
     "source": "https://docs.sentry.io/product/sentry-mcp/", "permissions": "Selected projects and issues",
     "dependencies": "Review provider account and authorization"},
]
REMOTE_PRESETS = {
    "github": ("https://api.githubcopilot.com/mcp/",
               "https://docs.github.com/en/copilot/how-tos/copilot-in-your-ide/customize-copilot/extend-copilot-with-tools-and-context/set-up-the-github-mcp-server"),
    "figma": ("https://mcp.figma.com/mcp",
              "https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/"),
    "context7": ("https://mcp.context7.com/mcp/oauth",
                 "https://github.com/upstash/context7/blob/master/plugins/agent-plugins/context7/README.md"),
    "sentry": ("https://mcp.sentry.dev/mcp", "https://mcp.sentry.dev/"),
}


def catalogue(repo):
    """Return unverified leads, not automatically installable providers."""
    path = Path(repo) / "pilots/v11-installer/catalog/mcp.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    candidates = list(data["candidates"])
    ids = {c["id"] for c in candidates}
    candidates += [dict(c) for c in EXTRA_LEADS if c["id"] not in ids] + [dict(CUSTOM)]
    return [{**c, **({"url": REMOTE_PRESETS[c["id"]][0], "setup": REMOTE_PRESETS[c["id"]][1]}
                      if c["id"] in REMOTE_PRESETS else {})} for c in candidates]


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate key")
        result[key] = value
    return result


def _jsonc(text):
    """Strip comments and trailing commas outside strings for read-only inventory."""
    tokens = re.compile(r'"(?:\\.|[^"\\])*"|//[^\r\n]*|/\*[\s\S]*?\*/|,\s*(?=[}\]])')
    return json.loads(tokens.sub(lambda m: m.group() if m.group().startswith('"') else
                                 ("" if m.group().startswith(",") else " "), text),
                      object_pairs_hook=_unique)


def inventory(home=None, project=None, env=None):
    """Read configuration names only. A configured entry does not imply a connection."""
    env = os.environ if env is None else env
    root = Path(home) if home else Path.home()
    xdg = env.get("XDG_CONFIG_HOME", "") if home is None and os.name != "nt" else ""
    config_root = Path(xdg) if xdg and Path(xdg).is_absolute() else root / ".config"
    sources = [("global", config_root / "opencode" / name)
               for name in ("opencode.json", "opencode.jsonc")]
    if project:
        sources += [("project", Path(project) / name) for name in ("opencode.json", "opencode.jsonc")]
    if home is None:
        if env.get("OPENCODE_CONFIG_DIR"):
            sources += [("override", Path(env["OPENCODE_CONFIG_DIR"]) / name)
                        for name in ("opencode.json", "opencode.jsonc")]
        if env.get("OPENCODE_CONFIG"):
            sources.append(("override", Path(env["OPENCODE_CONFIG"])))
    seen, records = set(), []
    for scope, path in sources:
        key = os.path.normcase(os.path.abspath(path))
        if key in seen or not path.is_file():
            continue
        seen.add(key)
        try:
            data = _jsonc(path.read_text(encoding="utf-8-sig"))
            mcp = data.get("mcp", {})
            if not isinstance(mcp, dict):
                raise ValueError("invalid mcp")
            servers = mcp.get("servers", {}) if "servers" in mcp else mcp
            if not isinstance(servers, dict):
                raise ValueError("invalid servers")
            for name in servers:
                if re.fullmatch(r"[a-zA-Z0-9_-]{1,80}", name):
                    records.append({"name": name, "scope": scope, "status": "CONFIGURED_UNVERIFIED"})
        except (ValueError, TypeError, AttributeError, OSError):
            records.append({"name": None, "scope": scope, "status": "CONFIG_UNREADABLE"})
    return records


def select(candidates, input_fn=input, output=print):
    output("Optional MCP integrations (source leads require review)")
    for i, candidate in enumerate(candidates, 1):
        output(f"  {i}. {candidate['name']} — {candidate['need']}")
    output("Enter comma-separated numbers, or Enter to skip.")
    try:
        answer = input_fn("MCP selection: ").strip()
    except (EOFError, KeyboardInterrupt):
        return []
    if not answer:
        return []
    try:
        indices = [int(item.strip()) for item in answer.split(",")]
        if any(i < 1 or i > len(candidates) for i in indices):
            raise ValueError()
        return [candidates[i - 1] for i in dict.fromkeys(indices)]
    except ValueError:
        output("Invalid selection; no integrations selected.")
        return []


def _validate_spec(data):
    if not isinstance(data, dict) or set(data) != {"name", "url"}:
        raise ValueError("Spec must contain only name and URL.")
    if not isinstance(data["name"], str) or not re.fullmatch(r"[a-z][a-z0-9_-]{0,47}", data["name"]):
        raise ValueError("Invalid MCP name.")
    if not isinstance(data["url"], str):
        raise ValueError("Invalid MCP URL.")
    url = urlsplit(data["url"])
    if url.scheme != "https" or not url.hostname or url.username or url.password or url.query or url.fragment:
        raise ValueError("Use an HTTPS endpoint without credentials, query or fragment.")
    return data


def _spec(path):
    return _validate_spec(json.loads(Path(path).read_text(encoding="utf-8"), object_pairs_hook=_unique))


def _json_objects(text):
    decoder, result = json.JSONDecoder(), []
    text = text.lstrip()
    while text.startswith("{"):
        obj, offset = decoder.raw_decode(text)
        result.append(obj)
        text = text[offset:].lstrip()
    return result


def _run_setup(repo, spec_path, extra, home=None, run=subprocess.run, batch=False):
    command = ["node", str(Path(repo) / "pilots/v11-installer/bin/factory.mjs"),
               "setup", "--platform", "opencode", "--mcp-specs" if batch else "--mcp-spec",
               str(Path(spec_path).resolve())]
    if home:
        command += ["--home", str(Path(home).resolve())]
    command += extra
    result = run(command, capture_output=True, text=True, encoding="utf-8", timeout=120, check=False)
    if result.returncode:
        # The native error may include configuration details. Do not copy it to logs.
        raise RuntimeError("Ostack MCP setup failed; inspect local configuration and retry the preview.")
    return _json_objects(result.stdout)


def preview_spec(repo, spec_path, home=None, run=subprocess.run):
    spec = _spec(spec_path)
    objects = _run_setup(repo, spec_path, ["--dry-run"], home, run)
    for obj in objects:
        if "mcp" in obj and "plan" in obj:
            return {"name": spec["name"], "url": spec["url"], "plan": obj["plan"],
                    "spec_sha256": obj["mcp"]["specSha256"], "changes": obj.get("changes", [])}
    raise RuntimeError("No MCP installation plan was produced. Check the existing setup.")


def apply_spec(repo, spec_path, spec_sha256, plan_sha256, home=None, run=subprocess.run):
    if not all(isinstance(v, str) and re.fullmatch(r"[0-9a-f]{64}", v)
               for v in (spec_sha256, plan_sha256)):
        raise ValueError("Both reviewed SHA-256 hashes are required.")
    _spec(spec_path)
    objects = _run_setup(repo, spec_path, ["--approve-mcp", spec_sha256, "--approve", plan_sha256], home, run)
    if any(obj.get("status") in ("applied", "unchanged") for obj in objects):
        return "APPLIED" if any(obj.get("status") == "applied" for obj in objects) else "UNCHANGED"
    return "PLAN_NOT_APPLIED"


def preview_specs(repo, spec_path, home=None, run=subprocess.run):
    specs = json.loads(Path(spec_path).read_text(encoding="utf-8"), object_pairs_hook=_unique)
    if not isinstance(specs, list) or not 1 <= len(specs) <= 16:
        raise ValueError("Provide between 1 and 16 MCP specifications.")
    # Validate with the same conservative rules before invoking the installer.
    for spec in specs:
        _validate_spec(spec)
    if len({s["name"] for s in specs}) != len(specs):
        raise ValueError("Duplicate MCP names.")
    objects = _run_setup(repo, spec_path, ["--dry-run"], home, run, batch=True)
    for obj in objects:
        if obj.get("status") == "unchanged":
            return {"specs": specs, "unchanged": True, "changes": []}
        if "mcp" in obj and "plan" in obj:
            return {"specs": specs, "plan": obj["plan"],
                    "spec_sha256": obj["mcp"]["specSha256"], "changes": obj.get("changes", [])}
    raise RuntimeError("No MCP batch plan was produced.")


def apply_specs(repo, spec_path, spec_sha256, plan_sha256, home=None, run=subprocess.run):
    if not all(isinstance(v, str) and re.fullmatch(r"[0-9a-f]{64}", v)
               for v in (spec_sha256, plan_sha256)):
        raise ValueError("Both reviewed SHA-256 hashes are required.")
    objects = _run_setup(repo, spec_path, ["--approve-mcp", spec_sha256, "--approve", plan_sha256],
                         home, run, batch=True)
    if any(obj.get("status") in ("applied", "unchanged") for obj in objects):
        return "APPLIED" if any(obj.get("status") == "applied" for obj in objects) else "UNCHANGED"
    return "PLAN_NOT_APPLIED"


def parse_mcp_status(text):
    servers = {}
    for line in re.sub(r"\x1b\[[0-9;]*m", "", text).splitlines():
        match = re.search(r"\b([a-zA-Z0-9_-]+)\s+(not connected|connected|pending|failed|error|disconnected|needs authentication)\b",
                          line, re.I)
        if match:
            state = match.group(2).lower()
            servers[match.group(1)] = ("CONNECTED" if state == "connected" else
                                       "AUTH_REQUIRED" if state == "needs authentication" else
                                       "PENDING" if state == "pending" else "FAILED")
    return servers


def _loopback_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def verify_opencode(executable, cwd, timeout=20, expected=(), run=subprocess.run,
                    popen=subprocess.Popen, port_fn=_loopback_port):
    """Opt-in only. Poll one private server; it may contact all configured MCPs."""
    if not executable or (os.name == "nt" and str(executable).lower().endswith((".cmd", ".bat", ".ps1"))):
        return {"status": "UNSUPPORTED", "servers": {}}
    server = None
    observed = {}
    try:
        port = port_fn()
        env = {**os.environ, "OPENCODE_PASSWORD": secrets.token_urlsafe(32),
               "OPENCODE_DISABLE_AUTOUPDATE": "true", "OPENCODE_DISABLE_TELEMETRY": "true",
               "OPENCODE_DISABLE_LSP_DOWNLOAD": "true"}
        server = popen([str(executable), "serve", "--hostname", "127.0.0.1", "--port", str(port)],
                       cwd=str(cwd), env=env, stdin=subprocess.DEVNULL,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if server.poll() is not None:
                return {"status": "SERVER_FAILED", "servers": observed}
            try:
                result = run([str(executable), "mcp", "list", "--server", f"http://127.0.0.1:{port}"],
                             cwd=str(cwd), env=env, capture_output=True, text=True,
                             encoding="utf-8", errors="replace", timeout=min(5, max(0.1, deadline-time.monotonic())),
                             check=False)
                if result.returncode == 0:
                    observed.update(parse_mcp_status(result.stdout))
                    if observed and (not expected or all(
                            observed.get(name) in ("CONNECTED", "FAILED", "AUTH_REQUIRED")
                            for name in expected)):
                        return {"status": "OBSERVED", "servers": observed}
            except subprocess.TimeoutExpired:
                pass
            time.sleep(min(0.5, max(0, deadline-time.monotonic())))
        return {"status": "TIMEOUT" if expected else "UNVERIFIED", "servers": observed}
    except OSError:
        return {"status": "UNVERIFIED", "servers": observed}
    finally:
        if server is not None and server.poll() is None:
            server.terminate()
            try:
                server.wait(timeout=3)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait(timeout=3)


def opencode_executable():
    return resolve_opencode()


def authenticate_opencode(name, cwd, run=subprocess.run):
    """Interactive native auth, only after the caller obtains consent."""
    if not re.fullmatch(r"[a-z][a-z0-9_-]{0,47}", name):
        return "UNSUPPORTED"
    exe = opencode_executable()
    if not exe:
        return "UNSUPPORTED"
    try:
        result = run([exe, "mcp", "auth", name], cwd=str(cwd), check=False)
        return "COMPLETED" if result.returncode == 0 else "FAILED"
    except (OSError, KeyboardInterrupt):
        return "CANCELLED_OR_FAILED"


def onboard_mcp(repo, home=None, project=None, input_fn=input, output=print):
    """Guide optional selection and one reviewed batch transaction."""
    existing = inventory(home, project)
    for entry in existing:
        output(f"MCP {entry['scope']}: {entry['name'] or '(unreadable)'} — {entry['status']}")
    if not existing:
        output("No MCP configuration found in inspected sources.")
    chosen = select(catalogue(repo), input_fn, output)
    results, pending = [], []
    for candidate in chosen:
        output(f"{candidate['name']} — {candidate['permissions']}")
        output(f"Dependencies: {candidate['dependencies']}")
        output(f"Source: {candidate.get('setup') or candidate['source'] or 'user supplied'}")
        output("Use the provider's secure authentication flow. Never enter a key here.")
        try:
            if candidate.get("url"):
                pending.append((candidate["id"], _validate_spec({"name": candidate["id"], "url": candidate["url"]})))
                continue
            output("No supported remote preset. Supply a reviewed HTTPS spec or skip.")
            spec = input_fn("Local reviewed HTTPS spec JSON path, or Enter to skip: ").strip()
            if not spec:
                results.append({"id": candidate["id"], "status": "SKIPPED"})
                continue
            pending.append((candidate["id"], _spec(spec)))
        except (ValueError, OSError, RuntimeError, subprocess.SubprocessError, EOFError, KeyboardInterrupt):
            output("Invalid or unavailable spec. Review the local file and existing configuration.")
            results.append({"id": candidate["id"], "status": "BLOCKED"})
    if pending:
        ids = [key for key, _ in pending]
        specs = [spec for _, spec in pending]
        try:
            with tempfile.TemporaryDirectory(prefix="ostack-mcp-") as tmp:
                batch = Path(tmp) / "specs.json"
                batch.write_text(json.dumps(specs), encoding="utf-8")
                plan = preview_specs(repo, batch, home)
                for spec in plan["specs"]:
                    output(f"Review {spec['name']} at {spec['url']}")
                if plan.get("unchanged"):
                    status = "UNCHANGED"
                else:
                    output(f"Plan {plan['plan']}; MCP spec {plan['spec_sha256']}")
                    for change in plan["changes"]:
                        output(str(change.get("file", "(file)")))
                    if input_fn("Apply this configuration? [y/N] ").strip().lower() == "y":
                        status = apply_specs(repo, batch, plan["spec_sha256"], plan["plan"], home)
                    else:
                        status = "SKIPPED"
                results.extend({"id": key, "status": status, "connectivity": "UNVERIFIED"} for key in ids)
                output(f"{status}. Authenticate through the provider if required.")
        except (ValueError, OSError, RuntimeError, subprocess.SubprocessError, EOFError, KeyboardInterrupt):
            output("MCP batch setup was not completed. Review specs and existing configuration.")
            results.extend({"id": key, "status": "BLOCKED", "connectivity": "UNVERIFIED"} for key in ids)
        if home is None and any(r.get("status") in ("APPLIED", "UNCHANGED") for r in results):
            for entry in results:
                if entry["status"] not in ("APPLIED", "UNCHANGED") or entry["id"] not in REMOTE_PRESETS:
                    continue
                try:
                    output("Authentication may open your browser and grant provider access.")
                    consent = input_fn(f"Start OpenCode authentication for {entry['id']}? [y/N] ").strip().lower() == "y"
                except (EOFError, KeyboardInterrupt):
                    consent = False
                entry["authentication"] = "NOT_RUN"
                if consent:
                    name = dict(pending)[entry["id"]]["name"]
                    with tempfile.TemporaryDirectory(prefix="ostack-mcp-auth-") as unrelated:
                        entry["authentication"] = authenticate_opencode(name, unrelated)
                    output("Authentication: " + entry["authentication"] + ". Connection is not yet verified.")
            try:
                output("Native verification may contact ALL configured MCP servers.")
                consent = input_fn("Run OpenCode connectivity check now? [y/N] ").strip().lower() == "y"
            except (EOFError, KeyboardInterrupt):
                consent = False
            if consent:
                exe = opencode_executable()
                with tempfile.TemporaryDirectory(prefix="ostack-mcp-probe-") as unrelated:
                    observed = verify_opencode(exe, unrelated, expected=[s["name"] for s in specs])
                by_id = {key: spec["name"] for key, spec in pending}
                for entry in results:
                    if entry["id"] in by_id and entry["status"] in ("APPLIED", "UNCHANGED"):
                        entry["connectivity"] = observed["servers"].get(by_id[entry["id"]], "UNVERIFIED")
                output("Native probe: " + observed["status"] + ". Unlisted servers remain unverified.")
    return {"configured_inventory": existing, "selections": results}
