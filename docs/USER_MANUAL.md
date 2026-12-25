# FakeDeafen — Complete User Manual

> **Author & Maintainer:** **aricxoo**  
> **Version:** `1.3.3`  
> **Supported Clients:** Equicord & Vencord (source builds) on Discord Stable, PTB, and Canary  
> **License:** GPL-3.0-or-later

---

## Table of Contents

1. [Introduction](#1-introduction)
2. [Important Warnings (ToS & Stock Installers)](#2-important-warnings-tos--stock-installers)
3. [Prerequisites](#3-prerequisites)
4. [First-Time Setup (From Scratch)](#4-first-time-setup-from-scratch)
   - [4.1 Equicord Setup (Windows)](#41-equicord-setup-windows)
   - [4.2 Vencord Setup (Windows)](#42-vencord-setup-windows)
   - [4.3 Linux / macOS Setup](#43-linux--macos-setup)
5. [Installing into an Existing Source Build](#5-installing-into-an-existing-source-build)
6. [Injecting Multiple Discord Clients (Stable, PTB, Canary)](#6-injecting-multiple-discord-clients-stable-ptb-canary)
7. [Enabling and Configuring FakeDeafen](#7-enabling-and-configuring-fakedeafen)
8. [Using FakeDeafen (Buttons, Shortcuts, Visual States)](#8-using-fakedeafen-buttons-shortcuts-visual-states)
9. [Toast Notifications Explained](#9-toast-notifications-explained)
10. [Updating FakeDeafen & Equicord/Vencord](#10-updating-fakedeafen--equicordvencord)
11. [Uninstalling / Reverting to Stock](#11-uninstalling--reverting-to-stock)
12. [Troubleshooting & Debugging](#12-troubleshooting--debugging)
13. [Frequently Asked Questions (FAQ)](#13-frequently-asked-questions-faq)
14. [Credits](#14-credits)

---

## 1. Introduction

**FakeDeafen** lets you appear **deafened and/or muted** to other people inside a Discord voice channel or DM call, while your **local microphone and headphones continue working normally**.

When toggled ON, FakeDeafen intercepts Discord's outbound voice-state updates (`voiceStateUpdate` and gateway opcode `4`) and sets `self_deaf` and/or `self_mute` to `true` before they reach Discord's servers. Because it never mutes or deafens your local audio engine (`MediaEngineStore`), you can still hear everyone and speak if you want.

---

## 2. Important Warnings (ToS & Stock Installers)

> [!CAUTION]
> **Discord Terms of Service:** Client modifications and voice-state spoofing violate Discord's Terms of Service. Although many users run client mods casually, there is always a risk of account action. Use at your own discretion.

> [!IMPORTANT]
> **Stock Installers Cannot Load Userplugins:**  
> Official GUI installers (`Equilotl.exe` / `VencordInstaller.exe`) install a prebuilt `.asar` bundle that **ignores `src/userplugins/`**. You must use a **source build** (`pnpm build` + `pnpm inject`).  
> Do **not** click "Repair" or "Update" in the stock GUI installer later, or it will overwrite your source build and remove FakeDeafen.

---

## 3. Prerequisites

Before starting, make sure you have:

| Tool | Requirement | Check Command |
| --- | --- | --- |
| **Git** | Any recent version | `git --version` |
| **Node.js** | `v22` or newer | `node -v` |
| **pnpm** | Latest (`npm install -g pnpm`) | `pnpm -v` *(or `pnpm.cmd -v` on Windows)* |
| **Discord Desktop** | Stable, PTB, and/or Canary installed | — |

### Installing pnpm on Windows (PowerShell)

```powershell
npm.cmd install -g pnpm
```

> **Why `.cmd`?** Default Windows PowerShell execution policy blocks `.ps1` shims like `npm.ps1` and `pnpm.ps1`. Using `npm.cmd` and `pnpm.cmd` works without changing system security policies.

---

## 4. First-Time Setup (From Scratch)

### 4.1 Equicord Setup (Windows)

```powershell
# Choose a clean folder for your source build (example: C:\DiscordMod)
mkdir C:\DiscordMod
cd C:\DiscordMod

# 1. Clone Equicord
git clone https://github.com/Equicord/Equicord
cd Equicord

# 2. Install dependencies
pnpm.cmd install --frozen-lockfile

# 3. Clone FakeDeafen directly into src\userplugins\fakeDeafen
git clone https://github.com/aricxooo/Fake-Defen-plugin-for-Discord.git src\userplugins\fakeDeafen

# 4. Build Equicord with FakeDeafen included
pnpm.cmd build

# 5. Inject into Discord
pnpm.cmd inject
```

### 4.2 Vencord Setup (Windows)

```powershell
mkdir C:\DiscordMod
cd C:\DiscordMod

# 1. Clone Vencord
git clone https://github.com/Vendicated/Vencord
cd Vencord

# 2. Install dependencies
pnpm.cmd install --frozen-lockfile

# 3. Clone FakeDeafen directly into src\userplugins\fakeDeafen
git clone https://github.com/aricxooo/Fake-Defen-plugin-for-Discord.git src\userplugins\fakeDeafen

# 4. Build Vencord with FakeDeafen included
pnpm.cmd build

# 5. Inject into Discord
pnpm.cmd inject
```

### 4.3 Linux / macOS Setup

```bash
git clone https://github.com/Equicord/Equicord   # or https://github.com/Vendicated/Vencord
cd Equicord                                       # or cd Vencord
pnpm install --frozen-lockfile
git clone https://github.com/aricxooo/Fake-Defen-plugin-for-Discord.git src/userplugins/fakeDeafen
pnpm build
pnpm inject
```

---

## 5. Installing into an Existing Source Build

If you already have an Equicord or Vencord source checkout:

### Using the 1-Click Script

**Windows (PowerShell):**
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1 -Path "C:\path\to\Equicord"
```
Add `-Inject` if you haven't injected that source build yet.

**Linux / macOS:**
```bash
chmod +x ./scripts/install.sh
./scripts/install.sh /path/to/Equicord
```
Add `--inject` if you haven't injected that source build yet.

### Using Manual Copy

1. Ensure the folder `<EquicordOrVencord>/src/userplugins/fakeDeafen/` exists.
2. Copy **`index.tsx`** and **`settings.ts`** directly inside it:
   ```text
   src/userplugins/fakeDeafen/
   ├── index.tsx
   └── settings.ts
   ```
3. Run `pnpm build` (or `pnpm.cmd build`).
4. Reload Discord with **`Ctrl + R`** (or run `pnpm inject` if this is the first time using a source build).

---

## 6. Injecting Multiple Discord Clients (Stable, PTB, Canary)

If you use more than one Discord client (for example, Stable + PTB + Canary), you can inject the same source build into all of them.

### Equicord (CLI)

Inside your Equicord source folder:

```powershell
node scripts/runInstaller.mjs -- -install -branch stable
node scripts/runInstaller.mjs -- -install -branch ptb
node scripts/runInstaller.mjs -- -install -branch canary
```

### Vencord / Interactive Installer

Run `pnpm inject` (or `pnpm.cmd inject`) and select each Discord installation when prompted.

> After patching all branches once, future plugin rebuilds (`pnpm.cmd build`) update **all** injected branches automatically — just press **`Ctrl + R`** in Discord!

---

## 7. Enabling and Configuring FakeDeafen

1. Open Discord.
2. Go to **User Settings** (gear icon, bottom-left).
3. Scroll down to **Equicord** *(or **Vencord**)* → **Plugins**.
4. Search for **`FakeDeafen`**.
5. Toggle the switch **ON**.
6. Click the **Settings (gear)** icon on the FakeDeafen card to customize:

| Setting | Default | What it does |
| --- | --- | --- |
| **fakeMute** | `true` | Shows you as **muted** to others when FakeDeafen is enabled |
| **fakeDeafen** | `true` | Shows you as **deafened** to others when FakeDeafen is enabled |
| **enableKeybind** | `true` | Lets you toggle FakeDeafen using **`Ctrl + Shift + Q`** |
| **mirrorOnCallTile** | `true` | Shows Discord's exact server-confirmed deafen/mute icon on **your own call tile** (`[🎧 username]`) and **VC sidebar row** |
| **showServerStateOverlay** | `false` | Optional: Shows an extra compact `[Mic / Deafen]` mirror pill next to the button |
| **alertOnMismatch** | `true` | Fires a critical warning toast if Discord's server fails to confirm within 2.5s or resets your fake state |

### Common Configurations

- **Fake Deafen + Fake Mute (default):** `fakeMute = true`, `fakeDeafen = true` — others see both muted and deafened icons.
- **Fake Mute only:** `fakeMute = true`, `fakeDeafen = false` — others see only the muted icon while you can still talk.
- **Fake Deafen only:** `fakeMute = false`, `fakeDeafen = true` — sends `self_deaf: true` (note: Discord servers visually display deafened users with both icons).

Changing these toggles while FakeDeafen is already ON immediately updates your live voice state in the VC.

---

## 8. Using FakeDeafen (Buttons, Shortcuts, Visual States)

### Toggle Methods

1. **User Area Button:** Located next to your native mute/deafen/settings icons in the bottom-left panel.
   - **Normal icon:** FakeDeafen is **OFF**.
   - **Blue dot:** **ARMED** (enabled outside a VC — will apply automatically when you join).
   - **Red glow + red slashed icon:** **ON** (background 24/7 auto-verify runs silently with zero toast spam).
   - **Orange glow + red `!` badge:** **ERROR / MISMATCH** (background auto-retry failed — others may see you LIVE!).
2. **Keyboard Shortcut:** Press **`Ctrl + Shift + Q`** anywhere inside Discord (requires `enableKeybind` enabled).
3. **Right-Click / Mirror Pill Click:** Re-verifies and pops a toast showing the **exact** state Discord's server currently broadcasts for you.

### Call Tile & VC Sidebar Mirror (`mirrorOnCallTile`)

Normally Discord draws your **own** call tile (`[🔇 username]`) and VC sidebar row using your *local* mic/headphone state, even when everyone else sees you as deafened.

Once Discord's server confirms your fake state via `VOICE_STATE_UPDATES`, FakeDeafen mirrors Discord's exact native **Headphones-Slash** (or **Mic-Slash** if only `fakeMute` is active) icon onto **both** your call tile and your VC sidebar row — so **your screen matches the opposite side 100%!**

- Your **bottom-left native Mute/Deafen buttons** remain untouched, so real local mute still works whenever you need it.
- If the server ever fails to confirm or resets your state, the mirrored icon is **removed immediately** so you never see a false deafen icon!

### Live Server-Mirror Pill (`showServerStateOverlay`)

When FakeDeafen is **ON** inside a voice channel, a tiny pill appears right next to the button showing **two live icons** strictly driven by Discord's raw `VOICE_STATE_UPDATES` gateway echo (never faked locally):

- **Red slashed icon** = Server confirmed you appear **muted / deafened** to others.
- **Green unslashed icon** = Server says others see your mic / audio **LIVE**!
- **Green border** = Server verified · **Amber border** = Waiting for echo · **Red border** = Mismatch warning!

### Where to Verify It's Working

> [!NOTE]
> Look at your **name in the Voice Channel member list**, **NOT** the bottom-left native mute/deafen buttons.

- **Bottom-left native buttons:** Show your **local** mic/headphone state (remains unmuted/undeafened so you can still hear and talk).
- **Voice Channel member list (and what others see):** Shows the **server-side** muted/deafened icon!

### Behavior on Restart / VC Switch

- On Discord restart, FakeDeafen always resets to **OFF** for safety.
- If you turn FakeDeafen **ON** while *not* in a VC, it stays armed and automatically applies ~150 ms after you join a voice channel.
- If you switch from one VC to another while FakeDeafen is **ON**, it automatically re-applies in the new VC.

---

## 9. Toast Notifications Explained

| Toast Message | Color | Meaning |
| --- | --- | --- |
| `Fake deafen on` | Green | Successfully sent spoofed voice state to Discord |
| `Fake deafen off` | Grey/Blue | Disabled and restored your real voice state |
| `Fake deafen on (join a VC to apply)` | Grey/Blue | Armed while outside a VC; will apply when you join one |
| `FakeDeafen: Gateway socket not found (check DevTools console)` | Red | Could not locate Discord's gateway socket — see [Section 12](#12-troubleshooting--debugging) |
| `FakeDeafen: Failed to send voice state (check DevTools console)` | Red | Socket was found, but sending threw an error — check DevTools console |

---

## 10. Updating FakeDeafen & Equicord/Vencord

### Update Only FakeDeafen

```powershell
cd <EquicordOrVencord>\src\userplugins\fakeDeafen
git pull
cd ..\..\..
pnpm.cmd build
```

### Update Both Equicord/Vencord and FakeDeafen

```powershell
cd <EquicordOrVencord>
git pull
pnpm.cmd install --frozen-lockfile

cd src\userplugins\fakeDeafen
git pull
cd ..\..\..

pnpm.cmd build
```

Press **`Ctrl + R`** inside Discord to reload the updated build.

> If Discord itself updates and removes the patch, just run `pnpm.cmd inject` (or the branch commands in Section 6) again.

---

## 11. Uninstalling / Reverting to Stock

### Remove Only FakeDeafen

1. Disable **FakeDeafen** in Discord → Settings → Plugins.
2. Delete the folder `<EquicordOrVencord>/src/userplugins/fakeDeafen/`.
3. Run `pnpm.cmd build` and press **`Ctrl + R`** in Discord.

### Remove Source Build Completely

```powershell
cd <EquicordOrVencord>
pnpm.cmd uninject
```

---

## 12. Troubleshooting & Debugging

### Checking Console Logs

1. Press **`Ctrl + Shift + I`** in Discord to open DevTools.
2. Switch to the **Console** tab.
3. Type `[FakeDeafen]` in the filter box.

Expected healthy logs:
- `Resolved GatewaySocket via GatewayConnectionStore`
- `Sent voice state (enabled=true, mute=true, deaf=true, channel=...)`

### Common Issues

1. **Plugin doesn't appear after `pnpm build`**
   - Double-check path: `src/userplugins/fakeDeafen/index.tsx` (not `src/userplugins/FakeDeafen/FakeDeafen/index.tsx`).
   - Confirm you are actually running the **source build** (not stock `Equilotl` / `VencordInstaller`).
2. **Build error: `Cannot find module` or outdated Equicord/Vencord**
   - Pull the latest Equicord/Vencord commit (`git pull && pnpm.cmd install --frozen-lockfile`) and rebuild.
3. **PowerShell error: `running scripts is disabled on this system`**
   - Use `npm.cmd` and `pnpm.cmd`, and run `install.ps1` with `powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1`.
4. **FakeDeafen suddenly stopped after restarting Discord**
   - Remember it resets to **OFF** on every restart — toggle it back ON.
   - If the plugin itself disappeared, check whether a Discord update or stock installer replaced `app.asar`. Re-run `pnpm.cmd inject`.

---

## 13. Frequently Asked Questions (FAQ)

**Q: Does this work on Discord Web?**  
A: It is built and tested for Equicord/Vencord Desktop source builds. Web extensions can't load custom local userplugins unless you build a custom web bundle (`pnpm buildWeb`).

**Q: Can other people still hear me if I speak while FakeDeafen is ON?**  
A: Yes! Your local mic stays active unless you actually mute yourself using Discord's native mute button.

**Q: Why doesn't the bottom-left deafen icon get a red slash?**  
A: Because your local client is not actually deafened. Your name in the VC member list shows the server-side muted/deafened icon that everyone else sees.

**Q: Does it work in DM / group calls as well as server voice channels?**  
A: Yes! For DM/group calls, `guildId` is automatically sent as `null`.

**Q: Will my existing Equicord/Vencord plugins and themes be lost?**  
A: No. Source builds keep using your existing `%APPDATA%\Equicord` (or `%APPDATA%\Vencord`) settings, themes, and plugin states.

---

## 14. Credits

- **Author & Maintainer:** **aricxoo**
- **License:** [GPL-3.0-or-later](../LICENSE)
- Based on Equicord / Vencord plugin APIs and adapted from `hyyven/Vencord-FakeDeafen`.
