"""Wisselwerk starten.

  python3 main.py                      opent het spel in de standaardbrowser
  python3 main.py --screenshot f.png   tekent het spel in een onzichtbare browser en bewaart een PNG
  python3 main.py --self-test f.json   speelt een puzzel met gescripte invoer en bewaart de resultaten
  python3 main.py --self-test-all f.json   speelt ELKE puzzel via de muis/vinger-invoer en bewaart de resultaten
  python3 main.py --screenshot f.png --level <id> [--at <tik>]   schermafdruk van één puzzel tijdens de rit

Het spel zelf is een web-app (index.html) voor Schoolwijs; dit script is enkel een starter.
"""
import html
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import webbrowser

HERE = pathlib.Path(__file__).resolve().parent
INDEX = HERE / "index.html"


def find_chrome():
    env = os.environ.get("CHROME")
    if env and pathlib.Path(env).exists():
        return env
    candidates = [
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    ]
    for c in candidates:
        if pathlib.Path(c).exists():
            return c
    for name in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"):
        p = shutil.which(name)
        if p:
            return p
    sys.exit("Geen Chrome, Chromium of Edge gevonden (zet de omgevingsvariabele CHROME).")


def run_chrome(extra, query, timeout=180):
    profile = tempfile.mkdtemp(prefix="wisselwerk-")
    url = INDEX.as_uri() + "?" + query
    cmd = [find_chrome(), "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
           "--hide-scrollbars", "--mute-audio", "--allow-file-access-from-files",
           "--user-data-dir=" + profile, "--window-size=1280,800"] + extra + [url]
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    finally:
        shutil.rmtree(profile, ignore_errors=True)


def screenshot(out, query="shot=1"):
    out = pathlib.Path(out).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists():
        out.unlink()
    # ongeveer 120+ beelden tekenen voor de foto genomen wordt
    run_chrome(["--screenshot=" + str(out), "--virtual-time-budget=6000"], query)
    if not out.exists() or out.stat().st_size < 1000:
        sys.exit("Geen schermafdruk gemaakt.")
    print("Schermafdruk bewaard:", out)


def self_test(out, every=False):
    out = pathlib.Path(out).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    if every:
        res = run_chrome(["--dump-dom", "--virtual-time-budget=5000000"], "selftest=1&all=1", timeout=1200)
    else:
        res = run_chrome(["--dump-dom", "--virtual-time-budget=40000"], "selftest=1")
    m = re.search(r'<pre id="selftest-result"[^>]*>(.*?)</pre>', res.stdout, re.S)
    data = None
    if m and m.group(1).strip():
        try:
            data = json.loads(html.unescape(m.group(1)))
        except ValueError:
            data = None
    if data is None:
        data = {"version": 1, "steps": [{"step": "error", "passed": False,
                                         "detail": "geen resultaat van de zelftest; stderr: " + res.stderr[-400:]}]}
    out.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    if every:
        bad = [s for s in data["steps"] if not s.get("passed")]
        for s in data["steps"]:
            print(("OK   " if s.get("passed") else "FOUT ") + s["step"] + ": " + s["detail"])
        print(f"{len(data['steps']) - len(bad)} van {len(data['steps'])} puzzels opgelost via de invoer")
    else:
        print(json.dumps(data, ensure_ascii=False, indent=2))
    return 0 if data["steps"] and all(s.get("passed") for s in data["steps"]) else 1


def main(argv):
    if "--screenshot" in argv:
        query = "shot=1"
        if "--level" in argv:
            query += "&level=" + argv[argv.index("--level") + 1]
        if "--at" in argv:
            query += "&at=" + argv[argv.index("--at") + 1]
        screenshot(argv[argv.index("--screenshot") + 1], query)
        return 0
    if "--self-test-all" in argv:
        return self_test(argv[argv.index("--self-test-all") + 1], every=True)
    if "--self-test" in argv:
        return self_test(argv[argv.index("--self-test") + 1])
    webbrowser.open(INDEX.as_uri())
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
