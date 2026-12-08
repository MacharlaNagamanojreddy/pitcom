#!/bin/bash
# Build "Pitcom.app" (and a .dmg) on a Mac.
#   ./scripts/build_mac.sh
# Needs Python 3.10+ from python.org or Homebrew. Output goes to dist/.
set -euo pipefail
cd "$(dirname "$0")/.."

PY=${PYTHON:-python3}
echo "==> Using $($PY --version) at $(command -v $PY)"

echo "==> Creating build environment"
$PY -m venv .build-venv
source .build-venv/bin/activate
python -m pip install -q --upgrade pip
python -m pip install -q -e ".[app]" pillow

echo "==> Making the app icon"
rm -rf build/icon.iconset && mkdir -p build/icon.iconset
python scripts/make_icon.py build/icon-1024.png
for s in 16 32 128 256 512; do
  sips -z $s $s build/icon-1024.png --out build/icon.iconset/icon_${s}x${s}.png >/dev/null
  d=$((s * 2))
  sips -z $d $d build/icon-1024.png --out build/icon.iconset/icon_${s}x${s}@2x.png >/dev/null
done
iconutil -c icns build/icon.iconset -o build/Pitcom.icns

echo "==> Building the video encoder"
swiftc -O -target arm64-apple-macos14.0 scripts/clipwriter.swift -o build/clipwriter

echo "==> Packaging with PyInstaller"
SAMPLES=()
# Only the sample sessions, not whatever else is in your local library.
for f in data/2025-10-FP1{,.meta}.json data/2026-07-R{,.meta}.json data/2026-23-R{,.meta}.json; do SAMPLES+=(--add-data "$f:samples"); done
rm -rf "dist/Pitcom.app" "dist/Pitcom"
pyinstaller --noconfirm --clean --windowed \
  --name "Pitcom" \
  --icon build/Pitcom.icns \
  --osx-bundle-identifier app.pitcom.desktop \
  --paths . \
  --add-data "pitwall/static:pitwall/static" \
  "${SAMPLES[@]}" \
  --add-binary "build/clipwriter:." \
  --add-data "pitwall/analytics/accuracy.json:pitwall/analytics" \
  --add-data "pitwall/finished_seasons.json:pitwall" \
  --collect-all fastf1 \
  --collect-submodules uvicorn \
  --collect-submodules pitwall \
  --collect-all webview \
  --exclude-module matplotlib --exclude-module tkinter --exclude-module IPython \
  scripts/app_entry.py

# Let the app's window follow the Mac's light/dark setting and show a proper version.
PLIST="dist/Pitcom.app/Contents/Info.plist"
VERSION=$(python -c "from pitwall.config import VERSION; print(VERSION)")
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $VERSION" "$PLIST" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Add :CFBundleShortVersionString string $VERSION" "$PLIST"
/usr/libexec/PlistBuddy -c "Add :LSMinimumSystemVersion string 14.0" "$PLIST" 2>/dev/null || /usr/libexec/PlistBuddy -c "Set :LSMinimumSystemVersion 14.0" "$PLIST"
/usr/libexec/PlistBuddy -c "Add :NSHighResolutionCapable bool true" "$PLIST" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :LSApplicationCategoryType string public.app-category.sports" "$PLIST" 2>/dev/null || true

# Ad-hoc sign so macOS will run it on this Mac.
codesign --force --deep --sign - "dist/Pitcom.app" 2>/dev/null || true

echo "==> Making the disk image"
rm -f "dist/Pitcom-$VERSION.dmg"
STAGE=$(mktemp -d)
cp -R "dist/Pitcom.app" "$STAGE/"
ln -s /Applications "$STAGE/Applications"
hdiutil create -quiet -volname "Pitcom" -srcfolder "$STAGE" -ov -format UDZO "dist/Pitcom-$VERSION.dmg"
rm -rf "$STAGE"

echo
echo "Done:"
echo "  dist/Pitcom.app   (double-click to run, or drag to Applications)"
echo "  dist/Pitcom-$VERSION.dmg   (installer disk image)"
