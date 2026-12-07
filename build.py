"""Bouwt het uploadbestand voor Schoolwijs (dist/wisselwerk.zip) en controleert de puzzels.

  python3 build.py
"""
import json
import pathlib
import subprocess
import sys
import zipfile

HERE = pathlib.Path(__file__).resolve().parent
FILES = ["index.html", "style.css", "engine.js", "levels.js", "game.js", "schoolwijs.json", "cover.svg"]
ALLOWED = {".html", ".css", ".js", ".json", ".svg"}


def main():
    # 1. Elke puzzel moet met zijn oplossing op te lossen zijn.
    r = subprocess.run(["node", str(HERE / "tests" / "levels.test.js")], capture_output=True, text=True)
    print(r.stdout.strip().splitlines()[-1] if r.stdout.strip() else r.stderr)
    if r.returncode:
        print(r.stdout)
        return 1
    # 2. Het manifest moet geldig zijn en elke gebruikte sleutel bevatten.
    manifest = json.loads((HERE / "schoolwijs.json").read_text(encoding="utf-8"))
    game = (HERE / "game.js").read_text(encoding="utf-8")
    for key in manifest["milestones"]:
        assert "'" + key + "'" in game, "mijlpaal niet gebruikt: " + key
    for f in FILES:
        assert (HERE / f).exists(), "ontbreekt: " + f
        assert pathlib.Path(f).suffix in ALLOWED
    for f in ("index.html", "game.js", "style.css"):
        text = (HERE / f).read_text(encoding="utf-8")
        assert "http://" not in text and "https://" not in text, "externe link in " + f
    # 3. Zip voor "Mijn apps".
    dist = HERE / "dist"
    dist.mkdir(exist_ok=True)
    out = dist / "wisselwerk.zip"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for f in FILES:
            z.write(HERE / f, f)
    print("Gebouwd:", out.relative_to(HERE), f"({out.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
