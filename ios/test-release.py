"""Exercise the archive checks with a disposable copy of the synced resources."""
import json
import plistlib
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ios = Path(__file__).resolve().parent
source = ios / "App" / "App"


def verify(*failures):
    result = subprocess.run([sys.executable, str(ios / "check-release.py"), str(app)],
                            capture_output=True, text=True)
    if result.returncode != int(bool(failures)) or any(f not in result.stderr for f in failures):
        sys.exit(result.stderr or "Release checks unexpectedly passed")


with tempfile.TemporaryDirectory() as directory:
    app = Path(directory)
    for folder in ("en.lproj", "zh-Hans.lproj", "public"):
        shutil.copytree(source / folder, app / folder)
    for name in ("PrivacyInfo.xcprivacy", "capacitor.config.json"):
        shutil.copyfile(source / name, app / name)
    info = plistlib.loads((source / "Info.plist").read_bytes())
    info.update(UIDeviceFamily=[1, 2], DTPlatformName="iphoneos", CAPACITOR_DEBUG="",
                CFBundleExecutable="App")
    (app / "App").touch()
    (app / "Info.plist").write_bytes(plistlib.dumps(info, fmt=plistlib.FMT_BINARY))
    verify()

    (app / "public" / "simulator-entry.js").touch()
    (app / "zh-Hans.lproj" / "InfoPlist.strings").unlink()
    (app / "PrivacyInfo.xcprivacy").unlink()
    (app / "capacitor.config.json").write_text(json.dumps({
        "loggingBehavior": "production", "server": {"url": "https://example.invalid"},
    }))
    verify("Test or debug file", "zh-Hans:", "PrivacyInfo.xcprivacy", "server.url", "Release logging")
    print("Release checks accepted clean resources and rejected test-only settings")
