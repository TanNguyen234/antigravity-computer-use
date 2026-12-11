# Batching, Verification & Recovery Reference (`cua-driver 0.70+`)

Always match the live MCP schemas (`run_steps`, `run_script`, `verify_state`).

## 1. `run_steps` Templates (Default Action Path)

Prefer the explicit `{tool, args}` form (up to 64 steps, max 60 s total, stops on first failure).

### A. Target-by-Name Form + Verification + Single Diff Observe (Zero Prior `get_window_state` Needed)
```json
{
  "session": "win-form-1",
  "app": "Notepad",
  "steps": [
    {
      "tool": "set_value",
      "args": { "role": "textfield", "name": "File name", "value": "notes.txt" },
      "expect": [{ "role": "textfield", "name": "File name", "value_contains": "notes.txt" }]
    },
    {
      "tool": "click",
      "args": { "role": "button", "name": "Save" },
      "expect": [{ "name": "Save", "gone": true }]
    }
  ],
  "observe": {}
}
```

### B. Token-Bound Calculator / UWP Batch (Fastest, Deterministic)
```json
{
  "session": "calc-1",
  "pid": 4242,
  "window_id": 131824,
  "steps": [
    { "tool": "click", "args": { "element_token": "s0000002a:14" } },
    { "tool": "click", "args": { "element_token": "s0000002a:15" } },
    { "tool": "click", "args": { "element_token": "s0000002a:22" } },
    { "tool": "click", "args": { "element_token": "s0000002a:19" } },
    { "tool": "click", "args": { "element_token": "s0000002a:28" } }
  ],
  "delay_ms": 20,
  "observe": {}
}
```
- **Token staleness rule**: Put token-targeted actions *before* actions that re-render the window; use `{role, name, nth?}` or split the batch after layout shifts.
- **`observe` defaults**: `since: "latest"`, `include_screenshot: false`, `max_elements: 250`. Pass `include_screenshot: true` only when visual proof is needed; omit `observe` to read nothing.

### C. Check-Only Wait / Assert Step (Read-Only)
```json
{
  "session": "win-wait-1",
  "pid": 4242,
  "window_id": 131824,
  "steps": [
    { "wait_for": { "role": "button", "name": "Export", "timeout_ms": 5000 } },
    { "expect": [{ "role": "button", "name": "Export", "enabled": true }] }
  ]
}
```

## 2. `run_script` Templates (Loops, Branches, Retries, Cross-Window)

Sandboxed QuickJS (no fs/network/timers; default 30 s / max 120 s; default 100 calls / max 500 calls; 32 MiB heap).

### A. Dynamic Loop & Readback
```javascript
const app = await cua.getApp("Calculator");
for (const btn of ["One", "Two", "Multiply", "Seven", "Equals"]) {
  await app.click({ role: "button", name: btn });
}
const rows = await app.query({ text: "84" });
return { matches: rows.map(r => r.value || r.label) };
```

### B. Conditional Branch + `CuaError` Recovery
```javascript
const app = await cua.getApp({ pid: 4242, windowId: 131824 });
try {
  await app.waitFor({ role: "button", name: "Confirm", timeout_ms: 1500 });
  await app.click({ role: "button", name: "Confirm" });
} catch (err) {
  // Dialog did not appear; read current status instead of failing blindly
}
const state = await app.getState({ since: "latest", include_screenshot: false });
return { snapshot_id: state.snapshot_id, diff: state.tree_diff || state.tree_markdown };
```

## 3. `verify_state` Predicates
```json
{
  "session": "calc-1",
  "pid": 4242,
  "window_id": 131824,
  "expect": [
    { "element": { "selector": { "label_contains": "84" }, "exists": true } }
  ],
  "stable_samples": 2,
  "timeout_ms": 3000,
  "include_screenshot": false
}
```
- **Note**: `verify_state` rejects `exists: false` (cannot prove absence across non-exhaustive walks) and returns `unknown` for web content (`untrusted_source`). Use the `browser-use` plugin for web pages.

## 4. Refusal & Error Recovery Matrix

| Error / Code | Cause | Next Action |
| :--- | :--- | :--- |
| `stale_element_token` / `stale_bare_row` | Window was re-read or mutated | Call `get_window_state({since: "latest", include_screenshot: false})` and use new `<snapshot_id>:N`. |
| `stale_revision` | `ui_tree_revision` changed since read | Re-read `get_window_state` and re-evaluate target before acting. |
| `background_unavailable` | Occluded point or target drops background events | Try `element_token` or `invoke_menu`; only retry with `delivery_mode: "foreground"` (or `foreground_fallback: true`) after user approval. |
| `window_scope_unproven` | Driver cannot prove element belongs to target HWND | Call `list_windows` and re-read exact `(pid, window_id)`. |
| `zoom_context_missing` / `screenshot_context_missing` | Snapshot/zoom expired or replaced | Call `get_window_state({include_screenshot: true})`, then `zoom` again on same MCP connection. |
| `0 of N elements match query` | Query too narrow or truncated tree | Widen `query` (`"a|b"`), increase `max_elements` (e.g. `1000`), or pass `timeout_ms: 5000`. |
| `parse_visual_regions` -> `not_installed` | Optional `cua-perception` extension absent | Never auto-install; fall back to `get_window_state` + `zoom` + multimodal reasoning. |
