<div align="center">
  <img src="assets/logo.svg" alt="antigravity-computer-use logo" width="96" height="96" />
  <h1>antigravity-computer-use</h1>
  <p>
    <strong>Background Windows Desktop GUI Automation Plugin &amp; Hardened MCP Wrapper for <code>cua-driver</code></strong>
  </p>
  <p>
    <a href="README.md"><strong>English</strong></a> ·
    <a href="README.vi.md">Tiếng Việt</a> ·
    <a href="https://github.com/TanNguyen234/antigravity-browser-use">Companion: Browser Use</a>
  </p>
  <p>
    <a href="https://github.com/TanNguyen234/antigravity-computer-use/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/TanNguyen234/antigravity-computer-use/ci.yml?branch=main&label=CI" alt="CI Status" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/MCP-stdio-38BDF8.svg" alt="MCP stdio" />
    <img src="https://img.shields.io/badge/tools-63%20%E2%86%92%2036%20desktop-6366F1.svg" alt="63 to 36 desktop tools" />
    <img src="https://img.shields.io/badge/dependencies-0%20npm-10B981.svg" alt="Zero npm dependencies" />
    <img src="https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20macOS%20%7C%20Linux-64748B.svg" alt="Platforms" />
  </p>
  <p>
    <img src="assets/banner.png" alt="antigravity-computer-use overview banner" width="100%" />
  </p>
</div>

---

Raw desktop drivers give AI agents 60+ unfiltered tools, zero guardrails against sensitive apps or destructive shortcuts, and no visual indicator showing which window the agent is touching.

**`antigravity-computer-use`** wraps [`cua-driver`](https://github.com/trycua/cua) into a focused, desktop-only Antigravity plugin and standalone MCP server. It trims the tool surface from **63 to 36 desktop tools**, enforces a **3-tier `PreToolUse` safety gate** (with recursive QuickJS inspection), ships **battle-tested Windows UIA/UWP/Vietnamese-IME playbooks**, and renders an **auto-compiled Win32 glass border overlay** directly above the target window—with **zero `.exe` binaries committed to Git**.

> Need to automate **real, logged-in Google Chrome tabs** instead of native desktop apps? Use the decoupled companion plugin: **[`TanNguyen234/antigravity-browser-use`](https://github.com/TanNguyen234/antigravity-browser-use)**.

---

## Why Not Just Raw `cua-driver`?

| Capability | Raw `cua-driver` | `antigravity-computer-use` |
| :--- | :--- | :--- |
| **Exposed MCP Tools** | 63 tools (desktop + browser + recording/ffmpeg bloat) | **36 desktop tools** (43% smaller tool list, trimmed descriptions) |
| **Safety Guardrails** | None at MCP hook boundary | **3-tier `PreToolUse` gate**: blocks password managers, banking/crypto apps, `regedit`/UAC/Admin shells, & dangerous hotkeys (`Win+R`, `Alt+F4`, `Shift+Del`) even inside QuickJS `run_script` |
| **Visual Focus Indicator** | None | **Win32 Style-A glass border** (`#38BDF8 → #6366F1`) tracking Z-order right above the target window (no `WS_EX_TOPMOST`), auto-hiding on occlusion or errors |
| **Binary Trust Model** | N/A | **100% auditable source** (no `.exe` in Git; auto-compiles `agy-border-overlay.cs` locally via Windows `.NET 4.x` `csc.exe`) |
| **Windows / IME Playbooks** | Generic | Built-in rules & skills for **UWP/AUMID**, **Electron**, **Vietnamese IME (UniKey/EVKey)**, **HiDPI `zoom`**, and **`run_steps` / `run_script` batching** |
| **Setup & Portability** | Manual path wiring | Zero-dependency Node.js 18+ wrapper with `${PLUGIN_ROOT}` & cross-OS `cua-driver` auto-discovery |

---

## Architecture

```mermaid
flowchart LR
    Agent["AI Agent<br/>(Antigravity / Claude Code / Cursor)"] --> Rules["rules/AGENTS.md + skills/computer-use<br/>(UIA-first, run_steps batching, IME-safe)"]
    Rules --> Gate["PreToolUse / PostToolUse Hooks<br/>(3-Tier Safety Gate + 24h Chat Grant)"]
    Gate --> Wrapper["cua-desktop-wrapper.mjs<br/>(63 → 36 tools, Z-order HWND tracking)"]
    Wrapper --> Driver["cua-driver mcp<br/>(Background UIA + QuickJS)"]
    Wrapper -. "Windows only (csc.exe cache)" .-> Overlay["agy-border-overlay.cs<br/>(2px Glass Border, non-topmost)"]
```

---

## 60-Second Quickstart

### Prerequisites
1. **Node.js 18+** (`node --version`)
2. **`cua-driver`** installed on your machine:
   - **Windows (PowerShell)**:
     ```powershell
     irm https://cua.ai/driver/install.ps1 | iex
     ```
   - **macOS / Linux**:
     ```bash
     /bin/bash -c "$(curl -fsSL https://cua.ai/driver/install.sh)"
     ```

### Option A — Install as an Antigravity Plugin (Recommended)

Run the one-command installer in PowerShell (clones or copies to `~/.gemini/config/plugins/computer-use` and pre-warms the Windows border overlay cache):

```powershell
git clone https://github.com/TanNguyen234/antigravity-computer-use.git
cd antigravity-computer-use
./scripts/install.ps1
```

Then open Antigravity **Customizations → Plugins** and reload/enable **Computer Use (Windows Desktop)**.

### Option B — Standalone MCP Server (Claude Code, Cursor, Codex, Windsurf)

Point any MCP client to `scripts/cua-desktop-wrapper.mjs`—zero `npm install` required:

```json
{
  "mcpServers": {
    "cua-desktop": {
      "command": "node",
      "args": ["/ABS/PATH/TO/antigravity-computer-use/scripts/cua-desktop-wrapper.mjs", "mcp"],
      "env": {
        "AGY_BORDER_ENABLED": "true",
        "AGY_COMPACT_TOOLS": "true"
      }
    }
  }
}
```

Or add via Claude Code CLI:

```bash
claude mcp add cua-desktop -- node /ABS/PATH/TO/antigravity-computer-use/scripts/cua-desktop-wrapper.mjs mcp
```

---

## 3-Tier Security & Trust Model

Every tool call passes through `scripts/pre-tool-use.mjs` before reaching `cua-driver`:

| Tier | Decision | What It Covers |
| :--- | :--- | :--- |
| **Tier 1** | `deny` *(Permanent)* | Password managers (`1Password`, `Bitwarden`, `KeePassXC`, `LastPass`, `Credential Manager`), banking & crypto wallet targets (URLs inside `url`/`urls` and `launch_app.additional_arguments` are inspected strictly by hostname so benign paths aren't false-denied), admin/system tools (`regedit`, `UAC`, `Task Manager`, `Administrator: PowerShell`), dangerous hotkeys (`Win+R`, `Win+X`, `Win+L`, `Alt+F4`, `Ctrl+Alt+Del`, `Ctrl+Shift+Esc`, `Shift+Del`) even inside `run_steps` or QuickJS `run_script`, and dangerous URL schemes (`javascript:`, `ms-msdt:`, `search-ms:`, `data:text/html`) in `launch_app`. |
| **Tier 2** | `allow` *(Auto)* | Pure inspection & verification calls: `list_apps`, `list_windows`, `get_window_state`, `verify_state`, `zoom`, `health_report`, background `scroll`/`move_cursor`, and check-only `run_steps`. |
| **Tier 3** | `force_ask` *(Once/Chat)* | First mutating action in a conversation asks once for explicit approval (tagging `[FOREGROUND FOCUS ESCALATION]` or `[DESKTOP POINTER ESCALATION]` if requested). After `PostToolUse` succeeds, safe mutating actions in that same chat run smoothly for 24h while Tier 1 blocks remain enforced. |

### Zero Binaries in Git
`scripts/overlay/agy-border-overlay.cs` is plain, auditable C# (~1,000 lines). On Windows, `cua-desktop-wrapper.mjs` hashes the `.cs` file and compiles it once in the background using the OS-built-in `.NET Framework 4.x` compiler (`csc.exe`) into `PLUGIN_DATA` or `%TEMP%\agy-border-cache`. On macOS and Linux, the overlay step is skipped silently.

---

## Configuration (`mcp_config.json` / Environment Variables)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `AGY_CUA_BIN` | Auto-detected | Override path to `cua-driver` (otherwise checks `PATH` and OS defaults). |
| `AGY_COMPACT_TOOLS` | `true` | Filters out 12 browser tools + 15 bloat tools (`63 → 36`) and trims verbose descriptions. |
| `AGY_BORDER_ENABLED` | `true` | Enable/disable the Win32 glass border overlay (`false` disables). |
| `AGY_BORDER_COLOR` | `#38BDF8` | Primary gradient border color (hex). |
| `AGY_BORDER_COLOR_END` | `#6366F1` | Secondary gradient border color (hex). |
| `AGY_BORDER_BADGE` | `true` | Show discreet status badge pill (`bottom-right`, `bottom-left`, or `top-right`). |
| `AGY_BORDER_LABEL` | `Antigravity` | Badge label text. |
| `AGY_BORDER_IDLE_MS` | `30000` | Auto-hide timeout (ms) after the last tool action. |
| `AGY_BORDER_FOREGROUND_ONLY` | `false` | Show border only when the controlled window is in the foreground. |
| `AGY_SC_MAX_CHARS` | `12000` | Max character budget when mirroring high-value `structuredContent` (places priority keys first, preserves plain-text `*data*` fields, and uses 40% head + 60% tail truncation). |

---

## Testing & Verification

Zero external dependencies are needed to run the full test suite:

```bash
npm test
# or directly:
node scripts/test-cua-desktop-wrapper.mjs
node scripts/test-pre-tool-use.mjs
```

See [SECURITY.md](SECURITY.md), [CONTRIBUTING.md](CONTRIBUTING.md), and [CHANGELOG.md](CHANGELOG.md) for details.

---

## Companion Ecosystem

- **[`antigravity-browser-use`](https://github.com/TanNguyen234/antigravity-browser-use)** — Dedicated real-Chrome CDP plugin (`21` browser-scoped tools, `--grant existing-profile` cookie preservation, auto `semantic_v2` with ~75–85% snapshot token compaction, and tab-scoped glass border).
- **[`trycua/cua`](https://github.com/trycua/cua)** — The underlying open-source Cua Driver binary powering native OS automation.
