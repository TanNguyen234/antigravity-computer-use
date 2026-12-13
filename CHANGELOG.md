# Changelog

## v1.1.0 (2026-12-14)

- **Desktop Wrapper Hardening (`cua-desktop-wrapper.mjs`)**:
  - **Accurate base64 redaction**: `looksLikeBase64Blob` checks for `data:image/...;base64,` headers or dense base64 payloads instead of corrupting long plain-text/tabular `*data*` fields.
  - **Priority keys & head+tail truncation**: `maybeMirrorStructuredContent` places high-value keys (`status`, `ok`, `error`, `refusal`, `next_call`, `window_id`, `pid`, `snapshot_id`, `session`) first and applies 40% head + 60% tail truncation above `AGY_SC_MAX_CHARS`.
  - **Nested `run_steps` HWND tracking**: `resolveHwndFromArgs` scans nested step objects cleanly (ignoring primitive/array keys like `expect`) instead of mis-indexing `Object.keys(st)[0]` and falling back to stale `lastActiveHwnd`.
  - **Flexible `snapshot_id` & PID extraction**: supports `launched_pid` / `app_pid` in window indexing and flexible `[a-zA-Z0-9_-]{2,48}` `snapshot_id` text fallback matching.
- **Safety Gate & Installer Hardening (`pre-tool-use.mjs`, `install.ps1`)**:
  - Extracts URL hostnames for `http(s)://` and `--flag=https://...` entries in `launch_app.additional_arguments` (preventing false denies on repo/notebook URL paths while still blocking sensitive hosts). Local `file://` opens in desktop apps remain `force_ask`.
  - Fixes PowerShell directory copy in `install.ps1` so upgrades overwrite cleanly without nesting directories, and installs docs/manifests consistently.

## v1.0.0 (2026-12-11)

- **Initial standalone release**, decoupled from browser automation (`antigravity-browser-use`).
- **Desktop-scoped MCP wrapper (`cua-desktop-wrapper.mjs`)**: filters out 12 browser tools and 15 unused recording/cursor bloat tools (`63 -> 36` focused desktop tools), trims verbose descriptions, and resolves `cua-driver` dynamically across Windows, macOS, and Linux.
- **100% auditable source**: removed prebuilt `.exe` binaries from Git; added background auto-compilation of `agy-border-overlay.cs` via Windows `.NET Framework 4.x` `csc.exe` plus `scripts/build-overlay.ps1`.
- **Hardened 3-tier safety gate**: `PreToolUse` / `PostToolUse` hooks protecting password managers, banking/crypto apps, admin tools, dangerous hotkeys (including inside `run_steps` & QuickJS `run_script`), and once-per-conversation grants.
- **Playbooks & rules**: Windows UWP/AUMID, Electron, Vietnamese IME-safe entry, HiDPI `zoom`, `run_steps`/`run_script` batching templates.
