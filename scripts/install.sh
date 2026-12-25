#!/usr/bin/env bash
# FakeDeafen Installer (by aricxoo) — Equicord & Vencord User Plugin
set -euo pipefail

echo "========================================"
echo "   FakeDeafen Installer (by aricxoo)    "
echo "   Equicord & Vencord User Plugin       "
echo "========================================"
echo ""

TARGET="${1:-}"
INJECT="${2:-}"

if [[ -z "$TARGET" ]]; then
    read -r -p "Enter path to your Equicord or Vencord source folder: " TARGET
fi

if [[ ! -f "$TARGET/package.json" ]]; then
    echo "[ERROR] Could not find package.json in: $TARGET"
    echo "Make sure this is a valid Equicord or Vencord source checkout."
    exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PLUGIN_DIR="$TARGET/src/userplugins/fakeDeafen"

echo "[1/3] Installing plugin files into: $PLUGIN_DIR"
mkdir -p "$PLUGIN_DIR"
cp -f "$REPO_DIR/index.tsx" "$PLUGIN_DIR/index.tsx"
cp -f "$REPO_DIR/settings.ts" "$PLUGIN_DIR/settings.ts"

cd "$TARGET"

if [[ ! -d "node_modules" ]]; then
    echo "[2/3] node_modules not found. Running pnpm install --frozen-lockfile..."
    pnpm install --frozen-lockfile
fi

echo "[2/3] Building with pnpm build..."
pnpm build

if [[ "$INJECT" == "--inject" ]]; then
    echo "[3/3] Injecting with pnpm inject..."
    pnpm inject
else
    echo "[3/3] Build complete! Run 'pnpm inject' if you haven't injected yet, then reload Discord (Ctrl+R)."
fi

echo ""
echo "Done! Enable 'FakeDeafen' in Equicord/Vencord Settings -> Plugins."
echo "Credit: aricxoo"
