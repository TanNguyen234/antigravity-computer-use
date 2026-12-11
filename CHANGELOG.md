# Changelog

## v1.0.0 (2026-12-11)

- **Initial standalone release**, decoupled from browser automation (`antigravity-browser-use`).
- **Desktop-scoped MCP wrapper (`cua-desktop-wrapper.mjs`)**: filters out 12 browser tools and 15 unused recording/cursor bloat tools (`63 -> 36` focused desktop tools), trims verbose descriptions, and resolves `cua-driver` dynamically across Windows, macOS, and Linux.
- **100% auditable source**: removed prebuilt `.exe` binaries from Git; added background auto-compilation of `agy-border-overlay.cs` via Windows `.NET Framework 4.x` `csc.exe` plus `scripts/build-overlay.ps1`.
- **Hardened 3-tier safety gate**: `PreToolUse` / `PostToolUse` hooks protecting password managers, banking/crypto apps, admin tools, dangerous hotkeys (including inside `run_steps` & QuickJS `run_script`), and once-per-conversation grants.
- **Playbooks & rules**: Windows UWP/AUMID, Electron, Vietnamese IME-safe entry, HiDPI `zoom`, `run_steps`/`run_script` batching templates.
