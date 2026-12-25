# Contributing to FakeDeafen

Thank you for helping improve **FakeDeafen** (maintained by **aricxoo**)!

## Reporting Bugs

Please open an issue using the [Bug Report template](.github/ISSUE_TEMPLATE/bug_report.md) and include:
- Client & version (**Equicord** or **Vencord**, plus **Discord Stable / PTB / Canary**)
- Any `[FakeDeafen]` logs from DevTools (`Ctrl + Shift + I` → **Console**)
- The exact toast message you saw

## Making Changes

1. Fork this repository and clone it into `<EquicordOrVencord>/src/userplugins/fakeDeafen`.
2. Edit `index.tsx` or `settings.ts`.
3. Rebuild with `pnpm build` (or `pnpm.cmd build` on Windows PowerShell).
4. Press `Ctrl + R` in Discord and test in a voice channel.
5. Open a pull request describing your change clearly.

## License

By contributing, you agree that your contributions will be licensed under **GPL-3.0-or-later** (see [LICENSE](LICENSE)).
