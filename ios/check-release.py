#!/usr/bin/env python3
"""Check a built Release bundle: python3 ios/check-release.py path/to/App.app"""
import json
import plistlib
import re
import sys
from pathlib import Path
from xml.parsers.expat import ExpatError

PERMISSIONS = {
    "NSMicrophoneUsageDescription",
    "NSCameraUsageDescription",
    "NSPhotoLibraryAddUsageDescription",
}
APP_FUNCTIONALITY = "NSPrivacyCollectedDataTypePurposeAppFunctionality"
TEST_OR_DEBUG_FILE = re.compile(
    r"simulator|xctest|xcuitest|webdriver|[-_]driver|\.debug\.dylib|__preview\.dylib", re.I)
errors = []


def check(ok, message):
    if not ok:
        errors.append(message)


def parse_strings(data):
    """Parse a .strings file as a binary plist, XML plist, or key/value text."""
    if data.startswith((b"bplist", b"<?xml")):
        return plistlib.loads(data)
    utf16 = data.startswith((b"\xff\xfe", b"\xfe\xff"))
    text = data.decode("utf-16" if utf16 else "utf-8-sig")
    text = re.sub(r"/\*.*?\*/|^\s*//[^\n]*", "", text, flags=re.S | re.M)
    pairs = re.findall(r'"?(\w+)"?\s*=\s*"((?:[^"\\]|\\.)*)"\s*;', text)
    return {key: re.sub(r"\\(.)", r"\1", value) for key, value in pairs}


def load(path, parse):
    """Return the parsed dictionary, or record an error and return {}."""
    try:
        value = parse(path.read_bytes())
        if isinstance(value, dict):
            return value
        errors.append(f"{path.name}: expected a dictionary")
    except (OSError, ValueError, ExpatError) as error:
        errors.append(f"{path.parent.name}/{path.name}: {error}")
    return {}


def check_settings(info):
    check(1 in info.get("UIDeviceFamily", []), "Info.plist: missing iPhone support")
    check(info.get("DTPlatformName") == "iphoneos", "Expected a device archive")
    check(info.get("CFBundleDevelopmentRegion") == "en", "Info.plist: development region must be en")
    check(str(info.get("CAPACITOR_DEBUG", "")).lower() in ("", "0", "false", "no"),
          "Info.plist: CAPACITOR_DEBUG is enabled")
    check(not info.get("NSAppTransportSecurity", {}).get("NSAllowsArbitraryLoads"),
          "Info.plist: arbitrary network loads allowed")


def check_strings(app, info):
    for language in ("en", "zh-Hans"):
        strings = load(app / f"{language}.lproj" / "InfoPlist.strings", parse_strings)
        for key in sorted(PERMISSIONS):
            value = strings.get(key, "")
            check(value.strip(), f"{language}: {key} missing")
            if language == "en":
                check(value == info.get(key), f"en: {key} differs from Info.plist")
            else:
                check(re.search(r"[\u4e00-\u9fff]", value), f"{language}: {key} is not Chinese")


def check_privacy(app):
    privacy = load(app / "PrivacyInfo.xcprivacy", plistlib.loads)
    check(privacy.get("NSPrivacyTracking") is False, "Privacy: tracking must be false")
    check(privacy.get("NSPrivacyTrackingDomains") == [], "Privacy: tracking domains must be empty")
    # Update this if the app's own Swift starts using a required-reason API.
    check(privacy.get("NSPrivacyAccessedAPITypes") == [], "Privacy: unexpected required-reason API")
    for item in privacy.get("NSPrivacyCollectedDataTypes", []):
        name = item.get("NSPrivacyCollectedDataType", "unnamed type")
        check(item.get("NSPrivacyCollectedDataTypeTracking") is False, f"Privacy: {name} used for tracking")
        check(item.get("NSPrivacyCollectedDataTypePurposes") == [APP_FUNCTIONALITY],
              f"Privacy: {name} must be for app functionality only")


def check_capacitor(app):
    index = app / "public" / "index.html"
    check(index.is_file() and index.stat().st_size > 0, "public/index.html missing or empty")
    if index.is_file():
        html = index.read_text()
        check('data-platform="ios"' in html, "Expected iOS entry page")
        scripts = re.findall(r'<script[^>]* src="([^"]+)"', html)
        check(any(src.startswith("/assets/") for src in scripts), "Missing bundled app script")
        for src in scripts:
            check(src.startswith("/") and ".." not in src and (index.parent / src.lstrip("/")).is_file(),
                  "Unexpected or missing script in iOS entry page")
    config = load(app / "capacitor.config.json", json.loads)
    server = config.get("server", {})
    check(not server.get("url"), "Capacitor: server.url is set")
    check(not server.get("cleartext"), "Capacitor: cleartext is enabled")
    for name, section in (("root", config), ("ios", config.get("ios", {}))):
        check(not section.get("webContentsDebuggingEnabled"), f"Capacitor {name}: web debugging enabled")
        # "production" logs plugin calls, including their data, in Release builds.
        check(section.get("loggingBehavior", "debug") in ("none", "debug"),
              f"Capacitor {name}: Release logging enabled")


def check_files(app, info):
    for path in sorted(app.rglob("*")):
        name = str(path.relative_to(app))
        check(not TEST_OR_DEBUG_FILE.search(name), f"Test or debug file bundled: {name}")
    executable = app / info.get("CFBundleExecutable", "App")
    check(executable.is_file(), "App executable missing")


def main():
    if len(sys.argv) != 2 or not Path(sys.argv[1]).is_dir():
        sys.exit("usage: check-release.py path/to/App.app")
    app = Path(sys.argv[1])
    info = load(app / "Info.plist", plistlib.loads)
    check_settings(info)
    check_strings(app, info)
    check_privacy(app)
    check_capacitor(app)
    check_files(app, info)
    if errors:
        sys.exit("\n".join(f"FAIL {error}" for error in errors))
    print("Release bundle OK")


if __name__ == "__main__":
    main()
