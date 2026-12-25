<div align="center">

# 🎧 FakeDeafen

**Appear deafened and/or muted in Discord voice channels while still hearing and speaking normally.**

Built for **Equicord** and **Vencord** source builds · Works on **Discord Stable, PTB, and Canary**

[![Version](https://img.shields.io/badge/version-1.2.0-red?style=for-the-badge)](CHANGELOG.md)
[![Client](https://img.shields.io/badge/Equicord%20%7C%20Vencord-Supported-5865F2?style=for-the-badge)](#installation)
[![License](https://img.shields.io/badge/license-GPL--3.0--or--later-blue?style=for-the-badge)](LICENSE)
[![Author](https://img.shields.io/badge/author-aricxoo-black?style=for-the-badge)](#credits)

[Features](#features) · [Quick Start](#installation) · [Usage](#usage) · [User Manual](USER_MANUAL.md) · [Troubleshooting](#troubleshooting) · [Credits](#credits)

</div>

---

## Overview

**FakeDeafen** is a lightweight, reliable Discord client userplugin maintained by **aricxoo** for **Equicord** and **Vencord**. Unlike older broken snippets that silently fail when Discord updates its internal socket modules, this version reliably locates Discord's `GatewaySocket`, hooks both `voiceStateUpdate` and outbound opcode `4` payloads, preserves voice state `flags`, auto-applies when joining or switching voice channels, and gives clear toast feedback if anything goes wrong.

> [!WARNING]
> **Terms of Service Notice:** FakeDeafen spoofs your outbound Discord voice state (`op: 4`). Modifying Discord's client and spoofing gateway state violates Discord's Terms of Service. Use it at your own risk.

---

## Features

| Feature | Details |
| --- | --- |
| **Call Tile & VC List Mirror** | Mirrors Discord's exact native deafen/mute icon onto **your own call tile** (`[🎧 username]`) and **VC sidebar row** once server-verified — both sides look identical! |
| **Live Server-Verified Mirror** | Mini `[Mic / Deafen]` pill right beside the button showing the **exact state Discord's server echoed back** (`VOICE_STATE_UPDATES`) — never fakes a checkmark! |
| **Mismatch Warning Alerts** | Fires a **critical warning toast** + orange `!` badge if the server fails to confirm within 2.5s or resets your voice state |
| **Right-Click Re-Verify** | Right-click the button (or click the mirror pill) to re-sync and check what others currently see |
| **User Area Toggle Button** | Headphones icon with live status badge (green `✓` verified, amber dot verifying, red `!` warning, blue dot armed) |
| **Keyboard Shortcut** | Toggle instantly with **`Ctrl + Shift + Q`** (can be disabled in settings) |
| **Separate Mute / Deafen Control** | Choose **Fake Mute**, **Fake Deafen**, or **both** independently |
| **Reliable Socket Detection** | Resolves `GatewayConnectionStore` → `getSocket + isConnected` → webpack scan fallback |
| **Dual Hook Protection** | Wraps both `socket.voiceStateUpdate` and `socket.send(op: 4)` so state stays spoofed |
| **Auto Re-apply on VC Switch** | Automatically re-sends your fake state when joining or switching voice channels |
| **Flag Preservation** | Preserves existing Discord voice state `flags` instead of blindly clobbering them |
| **Honest Feedback** | Real success, warning, and error toasts + `[FakeDeafen]` console diagnostics |
| **Clean Cleanup** | Unwraps hooks and restores your real voice state when disabled or stopped |

---

## How It Works

```mermaid
flowchart LR
    A["User clicks button / Ctrl+Shift+Q"] --> B["Toggle FakeDeafen state"]
    B --> C["Resolve Discord GatewaySocket"]
    C --> D["Wrap voiceStateUpdate & send (op: 4)"]
    D --> E["Send self_mute / self_deaf = true to server"]
    E --> F["VC list shows deafened/muted icon"]
    E --> G["Local mic & audio stay fully ON"]
```

---

## Requirements

Because Equicord and Vencord **stock installers cannot load custom userplugins**, you need:

- **Git** installed
- **Node.js `>= 22`**
- **pnpm** (`npm install -g pnpm` — on Windows PowerShell use `npm.cmd install -g pnpm`)
- A **source checkout** of [Equicord](https://github.com/Equicord/Equicord) or [Vencord](https://github.com/Vendicated/Vencord)

---

## Installation

### Method 1 — Direct `git clone` (Recommended)

`index.tsx` and `settings.ts` live directly at the root of this repository, so you can clone it straight into `src/userplugins/fakeDeafen`.

#### Equicord

```powershell
# 1. Clone Equicord (skip if you already have a source checkout)
git clone https://github.com/Equicord/Equicord
cd Equicord
pnpm install --frozen-lockfile

# 2. Clone FakeDeafen into src/userplugins/fakeDeafen
git clone https://github.com/<USERNAME>/<REPO>.git src/userplugins/fakeDeafen

# 3. Build and inject into Discord
pnpm build
pnpm inject
```

#### Vencord

```powershell
# 1. Clone Vencord (skip if you already have a source checkout)
git clone https://github.com/Vendicated/Vencord
cd Vencord
pnpm install --frozen-lockfile

# 2. Clone FakeDeafen into src/userplugins/fakeDeafen
git clone https://github.com/<USERNAME>/<REPO>.git src/userplugins/fakeDeafen

# 3. Build and inject into Discord
pnpm build
pnpm inject
```

> **Windows PowerShell tip:** If you see a script execution error (`cannot be loaded because running scripts is disabled`), use `pnpm.cmd` instead of `pnpm`.

---

### Method 2 — 1-Click Installer Script

#### Windows (PowerShell)

```powershell
# Build only (if Discord is already injected with your source build)
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Path "C:\path\to\Equicord"

# Build AND inject into Discord
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Path "C:\path\to\Equicord" -Inject
```

#### Linux / macOS (Bash)

```bash
chmod +x install.sh

# Build only
./install.sh /path/to/Equicord

# Build AND inject
./install.sh /path/to/Equicord --inject
```

---

### Method 3 — Manual Copy (or Release ZIP)

1. Download the release ZIP (or clone this repo).
2. Copy `index.tsx` and `settings.ts` into:
   - `<Equicord>/src/userplugins/fakeDeafen/` **or**
   - `<Vencord>/src/userplugins/fakeDeafen/`
3. Inside your Equicord/Vencord folder, run:
   ```bash
   pnpm build
   pnpm inject
   ```
4. Restart Discord (or press **`Ctrl + R`** if already injected).

---

## Usage

1. Open Discord → **User Settings → Equicord** *(or **Vencord**)* → **Plugins**.
2. Search for **`FakeDeafen`** and enable it.
3. Join any voice channel (server VC or DM call).
4. Click the **Headphones** icon in the bottom-left user area, **or** press **`Ctrl + Shift + Q`**.
   - The icon glows **red** with X marks when FakeDeafen is **ON**.
   - The **deafen/mute icon appears next to your name in the voice channel member list** (your bottom-left native mute/deafen buttons stay unchanged because your local audio and mic remain active).
5. Click the icon again (or press **`Ctrl + Shift + Q`**) to turn it **OFF** and restore your real voice state.

For full step-by-step instructions, multi-branch setup (Stable/PTB/Canary), updating, uninstalling, and FAQ, read the **[Complete User Manual (USER_MANUAL.md)](USER_MANUAL.md)**.

---

## Settings

| Setting | Type | Default | Description |
| --- | --- | --- | --- |
| `fakeMute` | Boolean | `true` | Appear muted to others while FakeDeafen is ON |
| `fakeDeafen` | Boolean | `true` | Appear deafened to others while FakeDeafen is ON |
| `enableKeybind` | Boolean | `true` | Toggle FakeDeafen using `Ctrl + Shift + Q` |
| `mirrorOnCallTile` | Boolean | `true` | Mirror the server-confirmed deafen/mute icon onto your own call tile and VC member list row |
| `showServerStateOverlay` | Boolean | `true` | Show live server-verified `[Mic / Deafen]` mirror pill beside the button in VC |
| `alertOnMismatch` | Boolean | `true` | Show a critical warning toast if the server fails to confirm or resets your fake state |

---

## Troubleshooting

| Problem / Toast | Fix |
| --- | --- |
| `FakeDeafen: Gateway socket not found` | Press `Ctrl + R` in Discord and check `Ctrl + Shift + I` → **Console** for `[FakeDeafen]` logs |
| `Fake deafen on (join a VC to apply)` | You enabled it outside a VC — join any voice channel and it applies automatically |
| Icon turns red, but no deafen icon on bottom-left button | That's expected! Check your name inside the **VC member list** (local audio stays ON) |
| Plugin missing in Plugins list | Make sure `index.tsx` and `settings.ts` are directly inside `src/userplugins/fakeDeafen/`, then run `pnpm build` |
| PowerShell says `pnpm.ps1 cannot be loaded` | Use `pnpm.cmd` and `npm.cmd` |
| Stopped working after running Equilotl / Vencord Installer | Running stock installers overwrites your source build — re-run `pnpm build` and `pnpm inject` |

---

## Updating

```powershell
cd src/userplugins/fakeDeafen
git pull
cd ../../..
pnpm build
```

Then press **`Ctrl + R`** inside Discord.

---

## Project Structure

```text
FakeDeafen/
├── index.tsx                        # Main plugin source (Equicord & Vencord)
├── settings.ts                      # Plugin settings schema
├── install.ps1                      # Windows 1-click installer
├── install.sh                       # Linux/macOS 1-click installer
├── README.md                        # Overview & quick install guide
├── USER_MANUAL.md                   # Detailed step-by-step user manual (EN + tips)
├── CHANGELOG.md                     # Version history
├── CONTRIBUTING.md                  # Contribution guide
├── LICENSE                          # GPL-3.0-or-later license
├── .gitignore                       # Git ignore rules
└── .github/ISSUE_TEMPLATE/
    └── bug_report.md                # GitHub bug report template
```

---

## Credits & License

- **Author & Maintainer:** **aricxoo**
- **License:** [GPL-3.0-or-later](LICENSE) (same license as Equicord and Vencord)
- **Upstream note:** Based on Equicord / Vencord plugin APIs and adapted from `hyyven/Vencord-FakeDeafen`.

---

<div align="center">

Made with ❤️ by **aricxoo**

</div>
