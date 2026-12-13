# Security Policy

## Defense-in-Depth Architecture

`antigravity-computer-use` enforces a 3-tier `PreToolUse` / `PostToolUse` hook gate (`scripts/pre-tool-use.mjs`, `scripts/post-tool-use.mjs`, `scripts/grant-store.mjs`) in front of `cua-driver`:

1. **Tier 1 (Permanent Deny — Never Bypassed by Conversation Grants)**:
   - Password managers (1Password, Bitwarden, KeePass/KeePassXC, LastPass, Dashlane, NordPass, Proton Pass, Enpass, RoboForm, Vaultwarden, Windows Credential Manager).
   - Banking, payment, and crypto wallet apps/targets (URLs passed via `url`/`urls` or `launch_app.additional_arguments` are inspected by hostname so benign paths are not false-denied).
   - Privilege-escalation & system-admin targets (`regedit`, UAC, `secpol.msc`, `gpedit.msc`, Windows Security/Defender, Task Manager, `Administrator:` Command Prompt/PowerShell).
   - Dangerous shortcuts (`Win+R`, `Win+X`, `Win+L`, `Alt+F4`, `Ctrl+Alt+Delete`, `Ctrl+Shift+Esc`, `Shift+Delete`), inspected recursively across top-level calls, `run_steps` shorthand/standard arrays, and QuickJS `run_script` strings.
   - Dangerous URL schemes (`javascript:`, `vbscript:`, `data:text/html`, `ms-msdt:`, `search-ms:`) in `launch_app`.
2. **Tier 2 (Read-Only Allow)**:
   - Pure inspection calls (`list_apps`, `list_windows`, `get_window_state`, `verify_state`, `zoom`, `health_report`, window-scoped `scroll`/`move_cursor`, check-only `run_steps`).
3. **Tier 3 (Once-Per-Conversation Grant)**:
   - First mutating call in a conversation triggers `force_ask` (with explicit `[FOREGROUND FOCUS ESCALATION]` or `[DESKTOP POINTER ESCALATION]` tags when focus/pointer escalation is requested). Grants are conversation-scoped and expire automatically after 24 hours.

## Auditable Source Code

- Zero pre-compiled `.exe` binaries are committed to this repository.
- The optional Windows Win32 border overlay ships solely as auditable C# source (`scripts/overlay/agy-border-overlay.cs`) and is compiled locally on Windows using the system's `.NET Framework 4.x` `csc.exe`.

## Reporting a Vulnerability

If you discover a safety-gate bypass or security issue, please open a private GitHub Security Advisory on `TanNguyen234/antigravity-computer-use` or email `tanntd.2005@gmail.com` with reproduction steps.
