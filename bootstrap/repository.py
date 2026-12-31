"""Conservative checkout preparation and local manifest verification."""

import hashlib
import json
import os
import re
import shutil
import stat
import subprocess
import tempfile
from pathlib import Path, PurePosixPath


REPOSITORY = "https://github.com/Goku-py/Ostack.git"
SHA256 = re.compile(r"[0-9a-f]{64}\Z")
ORIGIN = re.compile(r"(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)Goku-py/Ostack(?:\.git)?/?\Z", re.I)


def _git(args, cwd=None, timeout=60):
    executable = shutil.which("git")
    if not executable:
        raise RuntimeError("Git is unavailable")
    if os.name == "nt" and Path(executable).suffix.lower() in (".cmd", ".bat"):
        raise RuntimeError("Git command shim is unsupported")
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
    try:
        return subprocess.run([executable, *args], cwd=cwd, env=env, capture_output=True,
                              encoding="utf-8", errors="replace", timeout=timeout, check=False)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise RuntimeError("Git failed: " + type(exc).__name__) from exc


def _output(args, cwd):
    result = _git(args, cwd=cwd)
    if result.returncode:
        raise RuntimeError("Git inspection failed; check checkout ownership and access")
    return result.stdout.strip()


def prepare_repository(destination, *, approve_clone=False, approve_update=False):
    """Reuse a matching checkout, or perform an explicitly approved clone/update."""
    dest = Path(destination).expanduser().absolute()
    result = {"path": str(dest), "status": "BLOCKED", "changed": False}
    try:
        if dest.is_symlink() or (dest.exists() and _reparse(dest)):
            return {**result, "reason": "Destination is a link or reparse point"}
        if dest.exists():
            if not dest.is_dir():
                return {**result, "reason": "Destination is not a directory"}
            root = Path(_output(["rev-parse", "--show-toplevel"], dest)).resolve()
            if root != dest.resolve():
                return {**result, "reason": "Destination is not the checkout root"}
            origin = _output(["remote", "get-url", "origin"], dest)
            if not ORIGIN.fullmatch(origin):
                return {**result, "reason": "Checkout origin does not match Goku-py/Ostack"}
            dirty = _output(["status", "--porcelain=v1", "--untracked-files=normal"], dest)
            if dirty:
                return {**result, "status": "DIRTY", "reason": "Local changes preserved; review before using or updating"}
            if approve_update is True:
                proc = _git(["-c", "submodule.recurse=false", "pull", "--ff-only", "--no-rebase"],
                            cwd=dest, timeout=300)
                if proc.returncode:
                    return {**result, "reason": "Fast-forward update failed; inspect the checkout"}
                return {**result, "status": "READY", "changed": None, "update_attempted": True}
            return {**result, "status": "READY"}
        if approve_clone is not True:
            return {**result, "status": "CLONE_REQUIRED", "source": REPOSITORY}
        if not dest.parent.is_dir():
            return {**result, "reason": "Destination parent does not exist"}
        # Clone into a temporary sibling. A failed clone never replaces an existing path.
        with tempfile.TemporaryDirectory(prefix=".ostack-clone-", dir=dest.parent) as temp:
            checkout = Path(temp) / "checkout"
            proc = _git(["clone", "--no-recurse-submodules", "--", REPOSITORY, str(checkout)], timeout=300)
            if proc.returncode:
                return {**result, "reason": "Clone failed; check network and Git access"}
            if dest.exists() or dest.is_symlink():
                return {**result, "reason": "Destination appeared during clone"}
            checkout.rename(dest)
        return {**result, "status": "READY", "changed": True}
    except (OSError, RuntimeError, ValueError) as exc:
        # Error text originates in local checks and never includes remote output.
        return {**result, "reason": str(exc)}


def inspect_repository(destination):
    """Inspect only. Does not contact the remote or change the checkout."""
    return prepare_repository(destination)


def _reparse(path):
    attributes = getattr(path.lstat(), "st_file_attributes", 0)
    return bool(attributes & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0))


def verify_manifest(root):
    """Check listed bytes and revision. A local manifest alone cannot authenticate a source."""
    root = Path(root).resolve()
    errors = []
    normalized = []
    try:
        manifest_path = root / "PUBLIC-MANIFEST.json"
        if manifest_path.is_symlink() or _reparse(manifest_path):
            raise ValueError("Manifest is a link")
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        entries = manifest["entries"]
        if not isinstance(entries, list) or not entries:
            raise ValueError("Manifest entries are empty or invalid")
        if not isinstance(manifest["revision"], str) or not SHA256.fullmatch(manifest["revision"]):
            raise ValueError("Manifest revision is invalid")
        seen = set()
        pairs = []
        for item in entries:
            name, expected = item["path"], item["sha256"]
            if (not isinstance(name, str) or not name or not name.isascii() or "\\" in name
                    or ":" in name or "\t" in name or "\n" in name or "\r" in name):
                raise ValueError("Invalid manifest path")
            rel = PurePosixPath(name)
            if rel.is_absolute() or any(part in ("", ".", "..") for part in name.split("/")):
                raise ValueError("Unsafe manifest path")
            if name in seen or not isinstance(expected, str) or not SHA256.fullmatch(expected):
                raise ValueError("Duplicate path or invalid hash")
            seen.add(name)
            pairs.append((name, expected))
            target = root
            for part in rel.parts:
                target = target / part
                if target.is_symlink() or (target.exists() and _reparse(target)):
                    raise ValueError("Manifest path contains a link")
            if not target.is_file():
                errors.append(name + ": missing")
                continue
            digest = hashlib.sha256()
            with target.open("rb") as stream:
                for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                    digest.update(chunk)
            if digest.hexdigest() != expected:
                # Git for Windows may check out tracked UTF-8 text with CRLF.
                # Accept only an exact match to the manifest after CRLF->LF;
                # binary files and other content differences still fail.
                matched_eol = False
                if target.stat().st_size <= 16 * 1024 * 1024:
                    data = target.read_bytes()
                    if b"\x00" not in data and b"\r\n" in data:
                        try:
                            data.decode("utf-8")
                            matched_eol = hashlib.sha256(data.replace(b"\r\n", b"\n")).hexdigest() == expected
                        except UnicodeDecodeError:
                            pass
                if matched_eol:
                    normalized.append(name)
                else:
                    errors.append(name + ": hash mismatch")
        revision = hashlib.sha256("".join(name + "\t" + value + "\n"
                                           for name, value in sorted(pairs)).encode("utf-8")).hexdigest()
        if revision != manifest["revision"]:
            errors.append("Manifest revision mismatch")
        return {"status": "PASS" if not errors else "FAIL", "revision": revision,
                "count": len(pairs), "errors": errors, "normalized_crlf": normalized}
    except (OSError, ValueError, TypeError, KeyError) as exc:
        return {"status": "FAIL", "errors": [*errors, "Invalid manifest: " + type(exc).__name__]}
