# Windows Quirks & Runtime Reference (`cua-driver 0.70+`)

## 1. Antigravity Shell Isolation (`exebox-*`) vs MCP
- `run_command` executes in an isolated desktop (`thread_desktop=exebox-...`) where `cua-driver` CLI reports `EnumWindows visible: 0 windows`.
- `computer-use_cua-desktop` MCP runs in interactive Session `1+` (`Default` input desktop) with full `UIAutomation` and `D3D11` screen capture.
- Verify health anytime via read-only `health_report` and `list_windows`.

## 2. Win32 vs UWP / AppX (`ApplicationFrameHost`)
- Modern Windows 11 apps (Calculator, Notepad, Settings, Photos, Paint, Terminal) are packaged AppX apps:
  - Legacy `C:\Windows\System32\notepad.exe` / `calc.exe` stubs exit immediately after redirecting to the AppX broker, leaving a dead PID if launched naively. Always launch via `aumid`:
    - Calculator: `Microsoft.WindowsCalculator_8wekyb3d8bbwe!App`
    - Notepad: `Microsoft.WindowsNotepad_8wekyb3d8bbwe!App`
    - Paint: `Microsoft.Paint_8wekyb3d8bbwe!App`
    - Windows Terminal: `Microsoft.WindowsTerminal_8wekyb3d8bbwe!App`
    - Settings: `windows.immersivecontrolpanel_cw5n1h2txyewy!Microsoft.Windows.ImmersiveControlPanel`
  - Discover unknown AUMIDs via PowerShell `Get-StartApps | Where-Object Name -like "*App*"`.
- **UWP input quirk**: Top-level HWND belongs to `ApplicationFrameHost.exe`, while content runs in a child process (e.g. `CalculatorApp.exe`). `PostMessage(WM_LBUTTONDOWN)` and background `WM_CHAR` silently no-op on UWP `CoreInput`.
  - **Fix**: Always use `element_token` (`IUIAutomationInvokePattern::Invoke` / `ValuePattern`) or `run_steps` target-by-name (`{role, name}`).
  - **UWP context menus**: `right_click` skips UIA Invoke and uses `PostMessage`, which UWP drops. Focus the target element and send `hotkey({pid, keys: ["shift", "f10"]})`.

## 3. Electron, Chromium & Hotkey Dispatch
- Covers VS Code, Zalo (desktop webview), Slack, Discord, Notion (`Chrome_WidgetWin_*`).
- **Actual `hotkey` dispatch on Windows**:
  - **XAML / WinUI / UWP**: Background modifier hotkeys route via UIA `AcceleratorKey` (or `(Ctrl+X)` name match); returns `background_unavailable` if not exposed.
  - **Legacy Win32 with modifiers**: Uses `SendInput` + brief `SetForegroundWindow` swap (since `PostMessage` does not update `GetKeyState` / `TranslateAccelerator`); plain non-modifier keys (`enter`, `tab`, `f5`) use background `PostMessage`.
  - **Chromium / Electron**: Background modifier hotkeys return `background_unavailable` (`PostMessage` does not trigger DOM/renderer shortcuts safely). Use `browser-use` for web pages, or `hotkey({..., x, y})` / user-approved `delivery_mode: "foreground"` only when required.
- **Text input in Electron**: UIA `ValuePattern` echo does not prove renderer acceptance. Prefer `type_text({pid, window_id, x, y, text})` or `clipboard_write` + `Ctrl+V` when IME/diacritics fail. Escalate to `delivery_mode: "foreground"` only after `background_unavailable` + user approval.

## 4. Vietnamese IME & Unicode Entry
- Active Vietnamese IMEs (UniKey, EVKey, Windows Vietnamese Telex/VNI) intercept `WM_CHAR` / virtual keystrokes and corrupt accents or swallow characters during fast bursts.
- **Deterministic order**:
  1. `set_value({pid, element_token, value})` — atomic UIA `ValuePattern`, immune to IME.
  2. `clipboard_write({text})` -> focus field -> `hotkey({pid, keys: ["ctrl", "v"]})` -> verify via `get_window_state({since: "latest"})`. Best for multi-line or rich Electron inputs (Zalo, Notion, Slack).
  3. `type_text({..., delay_ms: 40})` — only when the control requires real per-keystroke events (search autocomplete).

## 5. HiDPI Coordinates & `zoom`
- `get_window_state` (`tree_format: "elements"`) returns both:
  - `frame`: element bounds in screen-absolute coordinates (the coordinate space used by `scope: "desktop"` actions — never pass `frame` to window-local clicks).
  - `screenshot_frame`: window-local PNG pixels (`frame_scale < 1` indicates downscaling).
- Always aim window clicks at the center of `screenshot_frame`, never `frame`.
- For small icons or dense layouts, call `zoom({pid, window_id, x1, y1, x2, y2})` (max 500 px width in scaled image coords; driver adds 20% padding), then `click({pid, window_id, x, y, from_zoom: true})` on the same MCP connection.

## 6. Background Visual Indicators (Style-A Glass Border)
- **Antigravity Window Border Overlay (`agy-border-overlay.cs` via `cua-desktop-wrapper.mjs`)**: Auto-compiled on Windows into cache via built-in `.NET Framework 4.x` `csc.exe` (zero `.exe` binaries shipped in Git). Draws a `2px` `#38BDF8 → #6366F1` glass gradient border with soft inner glow and a discreet bottom-right badge (`Antigravity`).
  - **Strict Window Scoping**: Never uses `WS_EX_TOPMOST` — tracks Z-order directly above the controlled window, hides automatically when occluded by another app, and hides immediately on tool errors or `end_session`.
  - **Zero-Allocation Idle**: Repaints only when geometry/label changes (`0%` idle bitmap allocation).
  - **Wrapper Env Vars** (`mcp_config.json`): `AGY_BORDER_ENABLED`, `AGY_BORDER_COLOR`, `AGY_BORDER_COLOR_END`, `AGY_BORDER_BADGE_POS` (`bottom-right`|`bottom-left`|`top-right`), `AGY_BORDER_FOREGROUND_ONLY`, `AGY_COMPACT_TOOLS`, `AGY_SC_MAX_CHARS`.
