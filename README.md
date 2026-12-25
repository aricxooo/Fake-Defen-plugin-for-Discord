# FakeDeafen — Equicord & Vencord Plugin

> Made & maintained by **aricxoo**

Appear **deafened and/or muted** in Discord voice channels while still being able to **hear and speak** normally.

Works on both **Equicord** and **Vencord** source builds (Stable, PTB, and Canary).

---

## Features

- One-click toggle button in the Discord user area (bottom-left)
- Keyboard shortcut: **`Ctrl+Shift+Q`** (can be toggled off in settings)
- Settings to choose **Fake Mute**, **Fake Deafen**, or both
- Reliable Discord `GatewaySocket` resolution (`GatewayConnectionStore` + webpack fallback)
- Hooks both `voiceStateUpdate` and raw `op: 4` gateway frames so your state stays spoofed
- Automatically re-applies when joining or switching voice channels while enabled
- Preserves voice state `flags` and shows real toast feedback if no socket / no VC is found

---

## Important Note (ToS)

> [!WARNING]
> FakeDeafen spoofs your outbound Discord voice state (`op: 4`). This violates Discord's Terms of Service. Use it at your own risk.

Stock installers (Equilotl / Vencord Installer) **cannot** load custom userplugins — you need a **source build** of Equicord or Vencord.

---

## Quick Install

### Option 1: Clone directly into `src/userplugins/fakeDeafen` (Recommended)

Because `index.tsx` and `settings.ts` are at the root of this repository, you can clone it straight into your Equicord or Vencord source folder.

#### For Equicord

```powershell
# 1. If you don't have an Equicord source checkout yet:
git clone https://github.com/Equicord/Equicord
cd Equicord
pnpm install --frozen-lockfile

# 2. Clone FakeDeafen into src/userplugins/
git clone https://github.com/aricxoo/FakeDeafen src/userplugins/fakeDeafen

# 3. Build and inject into Discord
pnpm build
pnpm inject
```

#### For Vencord

```powershell
# 1. If you don't have a Vencord source checkout yet:
git clone https://github.com/Vendicated/Vencord
cd Vencord
pnpm install --frozen-lockfile

# 2. Clone FakeDeafen into src/userplugins/
git clone https://github.com/aricxoo/FakeDeafen src/userplugins/fakeDeafen

# 3. Build and inject into Discord
pnpm build
pnpm inject
```

> Replace `https://github.com/aricxoo/FakeDeafen` with your actual repository URL if different.

*(On Windows PowerShell, if scripts are blocked by execution policy, use `pnpm.cmd` instead of `pnpm`.)*

---

### Option 2: 1-Click Helper Script

#### Windows (PowerShell)

Run inside this repo folder:

```powershell
# Copy into your Equicord or Vencord source folder and build:
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Path "C:\path\to\Equicord"

# Or also run inject automatically:
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Path "C:\path\to\Equicord" -Inject
```

#### Linux / macOS (Bash)

```bash
chmod +x install.sh
./install.sh /path/to/Equicord
# or with --inject
./install.sh /path/to/Equicord --inject
```

---

### Option 3: Manual Copy

1. Copy `index.tsx` and `settings.ts` into:
   - `<Equicord>/src/userplugins/fakeDeafen/` **or**
   - `<Vencord>/src/userplugins/fakeDeafen/`
2. Run `pnpm build` inside your Equicord/Vencord folder.
3. Run `pnpm inject` (only needed the first time).
4. Restart or press **`Ctrl+R`** in Discord.

---

## Usage

1. Open Discord → **User Settings → Equicord (or Vencord) → Plugins**.
2. Search for **FakeDeafen** and toggle it **ON**.
3. Join a voice channel.
4. Click the **Headphones** icon in the bottom-left user area or press **`Ctrl+Shift+Q`**.
   - The button glows **red** when enabled.
   - The **deafen/mute icon appears next to your name in the voice channel member list** (not on the bottom-left native mute/deafen buttons, because your local mic and audio stay active).

### Settings

| Option | Default | Description |
| --- | --- | --- |
| `fakeMute` | `true` | Appear muted to others while FakeDeafen is on |
| `fakeDeafen` | `true` | Appear deafened to others while FakeDeafen is on |
| `enableKeybind` | `true` | Enable toggling with `Ctrl+Shift+Q` |

---

## Updating

Inside your Equicord or Vencord folder:

```powershell
cd src/userplugins/fakeDeafen
git pull
cd ../../..
pnpm build
```

Press **`Ctrl+R`** in Discord to reload.

*(If you run a stock installer like Equilotl/Vencord Installer to "Repair", it will overwrite your source build with stock Equicord/Vencord and disable userplugins.)*

---

## Troubleshooting

- **"FakeDeafen: Gateway socket not found"** — Reload Discord (`Ctrl+R`) and check `Ctrl+Shift+I` → **Console** for `[FakeDeafen]` logs.
- **"Fake deafen on (join a VC to apply)"** — You toggled it on outside a voice channel. It will apply automatically as soon as you join one.
- **No deafen icon on bottom-left button?** — That's expected! Your local audio/mic remain ON. Check your name inside the **voice channel member list**.
- **PowerShell `npm`/`pnpm` script error?** — Use `npm.cmd` and `pnpm.cmd`.

---

## Credits

- **Plugin Author & Maintainer:** **aricxoo**
- **License:** GPL-3.0-or-later (see [LICENSE](LICENSE))
