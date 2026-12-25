# Changelog

All notable changes to **FakeDeafen** (by **aricxoo**) will be documented in this file.

## [1.0.0] — 2026-12-25

### Added
- Standalone **Equicord & Vencord** userplugin (`index.tsx` & `settings.ts`) at repo root for direct cloning into `src/userplugins/fakeDeafen`.
- User area toggle button with red active glow and `Ctrl + Shift + Q` keybind.
- Independent `fakeMute`, `fakeDeafen`, and `enableKeybind` settings.
- Reliable `GatewaySocket` resolution (`GatewayConnectionStore` → `getSocket + isConnected` → webpack scan fallback).
- Dual hooking for both `socket.voiceStateUpdate` and raw `socket.send` (`op: 4`) while preserving Discord voice state `flags`.
- Automatic re-apply on `CONNECTION_OPEN` and `VOICE_CHANNEL_SELECT`.
- Honest toast notifications (using the modern `{ text, variant }` `showToast` API) and `[FakeDeafen]` console logging for troubleshooting.
- Windows (`install.ps1`) and Linux/macOS (`install.sh`) 1-click installer scripts.
- Complete `README.md`, detailed `USER_MANUAL.md`, `CONTRIBUTING.md`, `LICENSE` (GPL-3.0-or-later), and GitHub bug report template.

### Credits
- Maintained by **aricxoo**
