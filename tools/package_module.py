#!/usr/bin/env python3
"""Builds the Foundry release assets:

    dist/shifting-labyrinths.zip   the module (module.json at the zip root)
    dist/module.json          the manifest, with `version` and a `download` link pinned to this release

Usage:
    python3 tools/package_module.py                 # uses the version in shifting-labyrinths/module.json
    python3 tools/package_module.py --version 1.2.0 # stamps a new version (the release workflow does this)

Attach both files to a GitHub release tagged v<version>. Foundry installs from
https://github.com/tritoch99/foundry-shifting-labyrinths/releases/latest/download/module.json
"""
import argparse
import json
import pathlib
import re
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
MODULE = ROOT / "shifting-labyrinths"
DIST = ROOT / "dist"
REPO = "https://github.com/tritoch99/foundry-shifting-labyrinths"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--version", help="release version, e.g. 1.2.0 (a leading 'v' is ignored)")
    args = ap.parse_args()

    manifest = json.loads((MODULE / "module.json").read_text())
    version = (args.version or manifest["version"]).lstrip("v")
    if not re.fullmatch(r"\d+(\.\d+)*([-+.][0-9A-Za-z.-]+)?", version):
        raise SystemExit(f"not a valid version: {version!r}")

    missing = [p for p in manifest.get("scripts", []) + manifest.get("styles", []) if not (MODULE / p).is_file()]
    if missing:
        raise SystemExit(f"module.json references missing files: {missing}")

    zip_name = f"{manifest['id']}.zip"
    manifest["version"] = version
    manifest["manifest"] = f"{REPO}/releases/latest/download/module.json"
    manifest["download"] = f"{REPO}/releases/download/v{version}/{zip_name}"
    manifest_text = json.dumps(manifest, indent=2) + "\n"

    DIST.mkdir(exist_ok=True)
    out = DIST / zip_name
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(MODULE.rglob("*")):
            if not f.is_file():
                continue
            rel = f.relative_to(MODULE).as_posix()
            if rel == "module.json":
                z.writestr(rel, manifest_text)
            else:
                z.write(f, rel)
        z.write(ROOT / "LICENSE", "LICENSE")
    (DIST / "module.json").write_text(manifest_text)
    print(f"Wrote dist/{zip_name} ({out.stat().st_size // 1024} KB) and dist/module.json for v{version}")


if __name__ == "__main__":
    main()
