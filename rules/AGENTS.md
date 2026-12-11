# Computer-Use (Windows Desktop Cua Driver) Rules

## 4-Tier Routing Precedence
1. **Native plugins & CLIs first**: `gmail`, `gdrive`, `gh`, `run_command`, file tools.
2. **SaaS APIs second**: Dedicated APIs (`composio`, REST CLIs) before driving GUI windows.
3. **Web automation via `browser-use` third**: Hand website/SPA tasks to the sibling `browser-use` plugin (real Chrome CDP via `browser_*` `semantic_v2`) or the built-in `browser` subagent. Never desktop-click web page content.
4. **`computer-use_cua-desktop` MCP last**: Native Windows desktop apps (Office, Zalo, File Explorer, Settings, Calculator, Electron/legacy apps).

## Speed, Token & Focus Invariants
- **MCP-only**: Never run `cua-driver` CLI via shell commands inside isolated desktops (`exebox-*` sees `0` live windows).
- **Minimal turns & tokens**: Reuse `(pid, window_id)` from `launch_app` and keep one `session`; batch >=2 actions in `run_steps(..., observe: {})`; pass `query` / `include_screenshot: false` when polling (PNG + `read_file` only for final visual proof).
- **Background-first**: Keep `delivery_mode: "background"`. Escalate to `foreground` or `bring_to_front` only after `background_unavailable` + user approval. Never use `Start-Process`, `SendInput`, `Win+S`, or `Ctrl+L`.

## Hard Safety Boundaries
- Never automate or read password managers, banking/payment/crypto wallet apps, UAC, `regedit`/Group Policy/Windows Security/Task Manager, or elevated Admin terminals.
- Never send `Win+R`, `Alt+F4`, `Ctrl+Alt+Del`, `Ctrl+Shift+Esc`, `Win+X`, `Win+L`, `Shift+Delete`, GUI-type into terminals/IDEs, or execute financial transfers/orders.
- First mutating action per chat prompts once via `PreToolUse`; subsequent safe actions auto-run while Tier 1 blocks remain enforced.
