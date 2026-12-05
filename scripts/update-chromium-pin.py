"""Pin the bundled Chromium runtime (Chrome for Testing) in launcher/runtime.json.

Usage: python scripts/update-chromium-pin.py [VERSION] [--cache DIR]

Without VERSION the current Stable version is used. Every platform archive is downloaded once, hashed
with SHA-256 and recorded with its size. Review the diff, then commit it: the launcher only installs
archives that match these hashes.
"""

import argparse
import hashlib
import json
import pathlib
import urllib.request

INDEX = "https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions.json"
BASE = "https://storage.googleapis.com/chrome-for-testing-public"
# launcher target -> (Chrome for Testing platform, executable relative to the stripped archive root)
PLATFORMS = {
    "linux-x86_64": ("linux64", "chrome"),
    "windows-x86_64": ("win64", "chrome.exe"),
    "macos-aarch64": ("mac-arm64", "Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"),
    "macos-x86_64": ("mac-x64", "Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"),
}
OUTPUT = pathlib.Path(__file__).resolve().parents[1] / "launcher" / "runtime.json"


def fetch(url, cache, name):
    path = cache / name
    if not path.exists():
        print("downloading", url)
        urllib.request.urlretrieve(url, path)
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest(), path.stat().st_size


parser = argparse.ArgumentParser()
parser.add_argument("version", nargs="?")
parser.add_argument("--cache", type=pathlib.Path, default=pathlib.Path("target/chromium-cache"))
args = parser.parse_args()
version = args.version
if version is None:
    with urllib.request.urlopen(INDEX) as response:
        version = json.load(response)["channels"]["Stable"]["version"]
args.cache.mkdir(parents=True, exist_ok=True)
targets = {}
for target, (platform, entrypoint) in PLATFORMS.items():
    url = f"{BASE}/{version}/{platform}/chrome-{platform}.zip"
    sha256, size = fetch(url, args.cache, f"{version}-{platform}.zip")
    targets[target] = {"url": url, "size": size, "sha256": sha256,
                       "stripPrefix": f"chrome-{platform}/", "entrypoint": entrypoint}
OUTPUT.write_text(json.dumps({"schemaVersion": 1, "name": "Chrome for Testing", "version": version,
                              "targets": targets}, indent=2) + "\n", encoding="utf-8")
print("wrote", OUTPUT)
