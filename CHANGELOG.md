# Changelog

All notable changes to **FakeDeafen** (by **aricxoo**) will be documented in this file.

## [1.3.3] — 2026-12-25

### Fixed
- Promoted inner `overlayTitleText` matches to the outer flex-row pill container (`promoteToOuterPill`) so the native `🔇` SVG is properly hidden and our `🎧` icon sits inline horizontally beside the username.
- Updated `findUsernameAnchor` to target direct flex children of the pill instead of nested spans.

## [1.3.2] — 2026-12-25

### Fixed
- Fixed double icon (native mic-slash not staying hidden) by hiding original status SVGs with `display: none !important` and restoring cleanly.
- Fixed vertical stacking on call tile pill (`overlayTitle`) by inserting our mirrored icon directly into the exact inline flex row of the replaced native SVG / username span.

## [1.3.1] — 2026-12-25

### Fixed
- Fixed early loop exit in `findSelfCallTilePills` when encountering nested `tile*` wrapper divs before reaching the avatar container.
- Added nested element deduplication so the mirror icon is always inserted into the outer pill container (never inside inner text spans).
- Replaced native mic-slash SVG directly in-place (preserving exact native `className`, `width`, `height`, and computed `color`).
- Added non-spammy `[FakeDeafen] DOM mirror (...)` diagnostic log for quick troubleshooting.

## [1.3.0] — 2026-12-25

### Changed & Added
- **24/7 Silent Background Verification & Watchdog:** Verification now runs quietly in the background with **no toast spam** on toggle or success. Automatically checks every 15 seconds for socket rotation/drift and silently retries up to 2× before firing a critical error alert.
- **Pixel-Matched Native Icons:** Call tile and VC sidebar mirror now inherits computed `width`, `height`, and `color` directly from Discord's native status SVG so both sides look completely identical.
- **Cleaner User Area Button:** Removed noisy permanent green checkmark badge; corner `!` badge now appears **only** when an error/mismatch actually happens.
- Changed `showServerStateOverlay` default to `false` (still available in settings if you want the extra mini pill).

## [1.2.0] — 2026-12-25

### Added
- **Call Tile & VC Member List Mirror** (`mirrorOnCallTile`, default `true`): Mirrors Discord's exact native `DeafIcon` / `MutedIcon` SVG onto your own call tile (`[🎧 username]`) and VC sidebar row **only once Discord's server confirms** your fake state via `VOICE_STATE_UPDATES`.
- Replaces the misleading local mic-slash (or blank mic-on) state on your own call tile so both sides display the exact same icon, while keeping your bottom-left real Mute/Deafen buttons untouched and fully functional.
- Instantly removes mirrored icons and restores Discord's original icon on disable, VC leave, or server mismatch.
- Updated mini mirror pill icons to use Discord's exact native SVG paths.

## [1.1.0] — 2026-12-25

### Added
- **Live Server-Verified Mirror Indicator:** Listens to raw `VOICE_STATE_UPDATES` gateway echoes from Discord's server to prove what other users *actually* see (zero false positives).
- **Compact `[Mic / Deafen]` Mirror Pill** (`showServerStateOverlay`, default `true`) next to the FakeDeafen button while active in VC — shows red slashed icons when server-verified muted/deafened, green unslashed icons if LIVE.
- **Verification Corner Badges** on the FakeDeafen button: green `✓` (confirmed), amber dot (verifying), red `!` (mismatch warning), blue dot (armed outside VC).
- **Critical Mismatch Alerts** (`alertOnMismatch`, default `true`): fires a warning toast if the server fails to confirm within 2.5s or resets your fake voice state.
- **Right-Click Re-Verify** on the button (and left-click on the mirror pill) to re-send and inspect live server state.
- Detailed multi-line tooltip showing server-confirmed visibility and local audio state.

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
