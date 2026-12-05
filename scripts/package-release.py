"""Build deterministic file inventories and assemble the four-target release."""

import argparse
import datetime
import hashlib
import json
import os
import pathlib
import plistlib
import re
import shutil
import subprocess
import tempfile
import time
import tomllib
import zipfile

TARGETS = {"linux-x86_64", "windows-x86_64", "macos-x86_64", "macos-aarch64"}
REPOSITORY = "https://github.com/Peter5235252/russian-roulette-revamped"


def runtime_pin(target):
    """The pinned Chromium (Chrome for Testing) runtime for a target, from launcher/runtime.json.
    The runtime is downloaded by the launcher at install time, not shipped inside the game package."""
    pins = json.loads((pathlib.Path(__file__).resolve().parents[1] / "launcher" / "runtime.json").read_text(encoding="utf-8"))
    pin = pins["targets"][target]
    os_name, arch = target.split("-", 1)
    return {"target": {"os": os_name, "arch": arch}, "version": pins["version"], "url": pin["url"], "format": "zip",
            "size": pin["size"], "sha256": pin["sha256"], "stripPrefix": pin["stripPrefix"],
            "entrypoint": pin["entrypoint"]}


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def note(path, relative):
    """Inventory entry. Symlinks are listed as aliases (sha256/size cover the link target text); other files
    carry whether they are executable (any owner execute bit, matching the launcher's check)."""
    if path.is_symlink():
        target = os.fsencode(os.readlink(path))
        return {"path": relative, "sha256": hashlib.sha256(target).hexdigest(), "size": len(target),
                "executable": False, "linkTarget": os.fsdecode(target)}
    return {"path": relative, "sha256": digest(path), "size": path.stat().st_size,
            "executable": bool(path.stat().st_mode & 0o100)}


def write_entry(bundle, path, relative):
    if not path.is_symlink():
        bundle.write(path, relative)
        return
    # Store the link itself (not its target) as a zip symlink entry whose payload is the target path.
    modified = time.localtime(max(path.lstat().st_mtime, 315532800))[:6]
    info = zipfile.ZipInfo(relative, modified)
    info.create_system = 3
    info.external_attr = (0o120777 << 16)
    info.compress_type = zipfile.ZIP_STORED
    bundle.writestr(info, os.fsencode(os.readlink(path)))


def launcher_name(target):
    suffix = ".exe" if target.startswith("windows-") else ".zip" if target.startswith("macos-") else ""
    return f"roulette-launcher-{target}{suffix}"


def package_launcher(target, binaries, output):
    executable = binaries / ("roulette-launcher.exe" if target.startswith("windows-") else "roulette-launcher")
    destination = output / launcher_name(target)
    if not target.startswith("macos-"):
        shutil.copyfile(executable, destination)
        return

    workspace = pathlib.Path(__file__).resolve().parents[1]
    version = tomllib.loads((workspace / "Cargo.toml").read_text(encoding="utf-8"))["workspace"]["package"]["version"]
    with tempfile.TemporaryDirectory(prefix="roulette-app-") as directory:
        app = pathlib.Path(directory) / "Russian Roulette Revamped.app"
        contents = app / "Contents"
        macos = contents / "MacOS"
        macos.mkdir(parents=True)
        installed = macos / executable.name
        shutil.copy2(executable, installed)
        installed.chmod(0o755)
        resources = contents / "Resources"
        resources.mkdir()
        shutil.copy2(workspace / "launcher" / "assets" / "icon.icns", resources / "icon.icns")
        with (contents / "Info.plist").open("wb") as plist:
            plistlib.dump({
                "CFBundleIdentifier": "io.github.Peter5235252.RouletteRevamped",
                "CFBundleName": "Russian Roulette Revamped",
                "CFBundleDisplayName": "Russian Roulette Revamped",
                "CFBundlePackageType": "APPL",
                "CFBundleExecutable": executable.name,
                "CFBundleIconFile": "icon",
                "CFBundleVersion": version,
                "CFBundleShortVersionString": version,
                "LSApplicationCategoryType": "public.app-category.games",
                "NSHighResolutionCapable": True,
            }, plist)
        subprocess.run(["codesign", "--force", "--sign", "-", app], check=True)
        subprocess.run(["codesign", "--verify", "--strict", app], check=True)
        subprocess.run(["ditto", "-c", "-k", "--sequesterRsrc", "--keepParent", app, destination.resolve()], check=True)


def package(target, source, binaries, output):
    output.mkdir(parents=True, exist_ok=True)
    os_name, arch = target.split("-", 1)
    suffix = ".exe" if os_name == "windows" else ""
    entry = "roulette-game" + suffix
    archive = output / f"game-{target}.zip"
    entries = [(binaries / entry, entry)]
    entries += [(file, "site/" + file.relative_to(source).as_posix())
                for file in sorted(source.rglob("*")) if file.is_symlink() or file.is_file()]
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as bundle:
        for file, relative in entries:
            write_entry(bundle, file, relative)
    package_launcher(target, binaries, output)
    metadata = {
        "target": {"os": os_name, "arch": arch},
        "format": "zip",
        "size": archive.stat().st_size,
        "sha256": digest(archive),
        "entrypoint": entry,
        "files": [note(file, relative) for file, relative in entries],
        # Consumed by the launcher's local-preview mode; the published manifest lists runtimes separately.
        "runtime": runtime_pin(target),
    }
    (output / f"{target}.json").write_text(json.dumps(metadata), encoding="utf-8")


def manifest(tag, inputs, output):
    version = re.fullmatch(r"v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))", tag)
    if version is None:
        raise ValueError("Expected a release tag of the form vMAJOR.MINOR.PATCH")
    output.mkdir(parents=True, exist_ok=True)
    artifacts = []
    runtimes = []
    for target in sorted(TARGETS):
        directory = inputs / target
        metadata = json.loads((directory / f"{target}.json").read_text(encoding="utf-8"))
        game = directory / f"game-{target}.zip"
        launcher = directory / launcher_name(target)
        if digest(game) != metadata["sha256"] or game.stat().st_size != metadata["size"]:
            raise ValueError(f"Invalid archive for {target}")
        for file in (game, launcher):
            shutil.copyfile(file, output / file.name)
        metadata.pop("runtime", None)
        metadata["url"] = f"{REPOSITORY}/releases/download/{tag}/{game.name}"
        artifacts.append(metadata)
        runtimes.append(runtime_pin(target))
    result = {
        "schemaVersion": 1,
        "gameVersion": version[1],
        "publishedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "releaseNotesUrl": f"{REPOSITORY}/releases/tag/{tag}",
        "minimumLauncherVersion": "0.1.0",
        "artifacts": artifacts,
        "runtimes": runtimes,
    }
    (output / "manifest.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    checksums = [f"{digest(file)}  {file.name}" for file in sorted(output.iterdir())]
    (output / "SHA256SUMS").write_text("\n".join(checksums) + "\n", encoding="utf-8")


parser = argparse.ArgumentParser()
commands = parser.add_subparsers(dest="command", required=True)
build = commands.add_parser("package")
build.add_argument("target", choices=sorted(TARGETS))
for name in ("source", "binaries", "output"):
    build.add_argument(name, type=pathlib.Path)
assembly = commands.add_parser("manifest")
assembly.add_argument("tag")
for name in ("inputs", "output"):
    assembly.add_argument(name, type=pathlib.Path)
args = parser.parse_args()
if args.command == "package":
    package(args.target, args.source, args.binaries, args.output)
else:
    manifest(args.tag, args.inputs, args.output)
