"""Read-only host inspection. Permission checks are advisory."""

import os
import platform
import shutil
import sys
from pathlib import Path


def _existing_parent(path):
    path = Path(path).expanduser().absolute()
    while not path.exists() and path.parent != path:
        path = path.parent
    return path


def analyze_host(home=None):
    """Return a small host inventory without modifying the filesystem."""
    home = Path(home or Path.home()).expanduser().absolute()
    system = platform.system()
    parent = _existing_parent(home)
    try:
        disk_free = shutil.disk_usage(parent).free
    except OSError:
        disk_free = None
    return {
        "status": "READY" if system in ("Windows", "Linux", "Darwin") else "UNSUPPORTED",
        "os": system,
        "os_version": platform.release(),
        "architecture": platform.machine(),
        "python": platform.python_version(),
        "python_supported": sys.version_info >= (3, 10),
        "home": str(home),
        "home_writable": os.access(parent, os.W_OK),
        "disk_free_bytes": disk_free,
    }
