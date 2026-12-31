#!/usr/bin/env python3
"""Build the standalone, reviewable Python bootstrap from bootstrap/*.py."""

import argparse
from pathlib import Path
import pprint

ROOT = Path(__file__).resolve().parents[1]
HEADER = '''#!/usr/bin/env python3
"""Generated Ostack bootstrap. Edit bootstrap/*.py and run tools/build-bootstrap.py."""
import sys
if sys.version_info < (3, 10):
    sys.exit("Ostack bootstrap requires Python 3.10 or newer.")
import importlib.abc
import importlib.util
from pathlib import Path

'''
FOOTER = '''
class EmbeddedBootstrap(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def find_spec(self, fullname, path=None, target=None):
        if fullname in SOURCES:
            return importlib.util.spec_from_loader(
                fullname, self, is_package=(fullname == "bootstrap"))
        return None

    def create_module(self, spec):
        return None

    def exec_module(self, module):
        name = module.__name__
        exec(compile(SOURCES[name], "<embedded " + name + ">", "exec"), module.__dict__)

sys.meta_path.insert(0, EmbeddedBootstrap())
from bootstrap.coordinator import main

if __name__ == "__main__":
    sys.exit(main(launcher=Path(__file__)))
'''


def render():
    sources = {}
    for file in sorted((ROOT / "bootstrap").glob("*.py")):
        name = "bootstrap" if file.name == "__init__.py" else "bootstrap." + file.stem
        sources[name] = file.read_text(encoding="utf-8")
    return HEADER + "SOURCES = " + pprint.pformat(sources, width=100, sort_dicts=True) + "\n" + FOOTER


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    target = ROOT / "install-ostack.py"
    content = render()
    if args.check:
        if not target.is_file() or target.read_text(encoding="utf-8") != content:
            print("Standalone bootstrap is out of date.")
            return 1
    else:
        target.write_text(content, encoding="utf-8", newline="\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
