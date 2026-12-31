#!/usr/bin/env python3
"""Portable entry point for the existing Ostack setup transaction."""

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path


INSTALLER = Path(__file__).resolve().parent / "pilots" / "v11-installer" / "bin" / "factory.mjs"
SHA256 = re.compile(r"[0-9a-fA-F]{64}\Z")
PLATFORMS = {"opencode", "codex", "claude"}


def digest(value):
    if not SHA256.fullmatch(value):
        raise argparse.ArgumentTypeError("expected a 64-character SHA-256 hex digest")
    return value.lower()


def platforms(value):
    names = value.split(",")
    if not names or any(name not in PLATFORMS for name in names) or len(set(names)) != len(names):
        raise argparse.ArgumentTypeError("choose comma-separated opencode, codex, claude")
    return value


def parser():
    p = argparse.ArgumentParser(description="Preview or approve Ostack's global setup.")
    p.add_argument("--platform", type=platforms, default="opencode")
    p.add_argument("--profile", choices=("core", "full", "design", "integration"), default="core")
    action = p.add_mutually_exclusive_group()
    action.add_argument("--dry-run", action="store_true", help="preview only (the default)")
    action.add_argument("--approve", type=digest, metavar="PLAN_SHA256", help="apply the reviewed plan")
    p.add_argument("--home", type=Path, help="absolute isolated test home")
    p.add_argument("--replace-opencode-conflicts", action="store_true")
    p.add_argument("--needs", help="comma-separated MCP recommendation IDs")
    p.add_argument("--version-pin")
    p.add_argument("--archive", type=Path)
    p.add_argument("--sha256", type=digest)
    p.add_argument("--mcp-spec", type=Path)
    p.add_argument("--approve-mcp", type=digest)
    p.add_argument("--mcp-schema", choices=("v1", "v2"))
    return p


def command(args, node):
    result = [node, str(INSTALLER), "setup", "--platform", args.platform, "--profile", args.profile]
    result += ["--approve", args.approve] if args.approve else ["--dry-run"]
    for flag in ("home", "needs", "version_pin", "archive", "sha256", "mcp_spec", "approve_mcp", "mcp_schema"):
        value = getattr(args, flag)
        if value is not None:
            result += ["--" + flag.replace("_", "-"), str(value)]
    if args.replace_opencode_conflicts:
        result.append("--replace-opencode-conflicts")
    return result


def applied_or_unchanged(output):
    # The installer prints a plan followed by an applied result, or a single
    # unchanged result. A stale approval prints only a new plan.
    decoder = json.JSONDecoder()
    remaining = output.lstrip()
    while remaining:
        try:
            item, end = decoder.raw_decode(remaining)
        except ValueError:
            return False
        if isinstance(item, dict) and item.get("status") in ("applied", "unchanged"):
            return True
        remaining = remaining[end:].lstrip()
    return False


def main(argv=None):
    p = parser()
    args = p.parse_args(argv)
    if args.home is not None and not args.home.is_absolute():
        p.error("--home must be an absolute path")
    if bool(args.archive) != bool(args.sha256):
        p.error("--archive and --sha256 must be provided together")
    node = shutil.which("node")
    if not node:
        print("Node.js 24 or newer is required; node was not found on PATH.", file=sys.stderr)
        return 1
    if not INSTALLER.is_file():
        print("Ostack installer not found: " + str(INSTALLER), file=sys.stderr)
        return 1
    try:
        version = subprocess.run([node, "--version"], capture_output=True, text=True, timeout=10, check=True)
        match = re.match(r"v?(\d+)\.", version.stdout.strip())
        if not match or int(match.group(1)) < 24:
            print("Node.js 24 or newer is required.", file=sys.stderr)
            return 1
        cmd = command(args, node)
        if not args.approve:
            return subprocess.run(cmd, check=False).returncode
        result = subprocess.run(cmd, capture_output=True, check=False)
        sys.stdout.buffer.write(result.stdout)
        sys.stdout.buffer.flush()
        sys.stderr.buffer.write(result.stderr)
        if result.returncode:
            return result.returncode
        if not applied_or_unchanged(result.stdout.decode("utf-8", errors="replace")):
            print("Plan was not applied. Review the current plan and approve its hash.", file=sys.stderr)
            return 2
        return 0
    except (OSError, subprocess.SubprocessError) as error:
        print("Could not run Ostack setup: " + str(error), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
