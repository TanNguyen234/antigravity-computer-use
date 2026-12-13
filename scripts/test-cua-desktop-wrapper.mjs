// Automated Test Suite for cua-desktop-wrapper.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wrapperPath = path.join(__dirname, 'cua-desktop-wrapper.mjs');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cua-desktop-wrapper-test-'));
const mockCuaPath = path.join(tmpDir, 'mock-cua.mjs');
const mockOverlayPath = path.join(tmpDir, 'mock-overlay.mjs');
const overlayLogPath = path.join(tmpDir, 'overlay-log.jsonl');

fs.writeFileSync(mockCuaPath, `
import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  if (!line.trim()) return;
  const req = JSON.parse(line);
  if (req.method === 'initialize') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2025-03-26', serverInfo: { name: 'mock-cua', version: '0.70.2' } } }) + '\\n');
    return;
  }
  if (req.method === 'tools/list') {
    const longDesc = 'Click an element on Windows. ' + 'Very verbose macOS Spaces paragraph. '.repeat(35);
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: req.id,
      result: {
        tools: [
          { name: 'list_windows', description: 'List open windows.', inputSchema: { type: 'object', properties: {} } },
          { name: 'get_window_state', description: 'Read window state.', inputSchema: { type: 'object', properties: {} } },
          { name: 'click', description: longDesc, inputSchema: { type: 'object', properties: { pid: { type: 'integer' } } } },
          { name: 'run_steps', description: 'Run batched desktop steps.', inputSchema: { type: 'object', properties: {} } },
          { name: 'run_script', description: 'Run QuickJS script.', inputSchema: { type: 'object', properties: {} } },
          { name: 'verify_state', description: 'Verify window state.', inputSchema: { type: 'object', properties: {} } },
          { name: 'get_browser_state', description: 'Read browser state.', inputSchema: { type: 'object', properties: {} } },
          { name: 'browser_prepare', description: 'Attach browser.', inputSchema: { type: 'object', properties: {} } },
          { name: 'browser_navigate', description: 'Navigate browser.', inputSchema: { type: 'object', properties: {} } },
          { name: 'page', description: 'Read page text.', inputSchema: { type: 'object', properties: {} } },
          { name: 'start_recording', description: 'Start video recording.', inputSchema: { type: 'object', properties: {} } },
          { name: 'replay_trajectory', description: 'Replay trajectory.', inputSchema: { type: 'object', properties: {} } },
          { name: 'install_ffmpeg', description: 'Install ffmpeg.', inputSchema: { type: 'object', properties: {} } },
          { name: 'parse_visual_regions', description: 'Parse visual regions.', inputSchema: { type: 'object', properties: {} } },
        ],
      },
    }) + '\\n');
    return;
  }
  if (req.method === 'tools/call') {
    const { name, arguments: a } = req.params;
    if (name === 'list_windows') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{
            type: 'text',
            text: JSON.stringify({
              windows: [
                { window_id: 591030, pid: 7832, app_name: 'ApplicationFrameHost.exe', title: 'Calculator' },
              ],
            }),
          }],
        },
      }) + '\\n');
    } else if (name === 'get_window_state' && a && a.test_mode === 'text_snap') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'window_id=888456 pid=9911 snapshot_id=snap_win_42' }],
        },
      }) + '\\n');
    } else if (name === 'get_window_state') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'window_id=591030 pid=7832 snapshot_id=s00000001' }],
          structuredContent: { window_id: 591030, pid: 7832, snapshot_id: 's00000001' },
        },
      }) + '\\n');
    } else if (name === 'click') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'Clicked ok' }],
          structuredContent: { ok: true, elapsed_ms: 14 },
        },
      }) + '\\n');
    } else if (name === 'get_session') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'Session ok' }],
          structuredContent: {
            session: 's1',
            table_data: 'Row 0: Metric=42.5, Status=OK\\n'.repeat(80),
            screenshot_data: 'data:image/png;base64,' + 'A'.repeat(2000),
            image_base64: 'iVBORw0KGgo' + 'B'.repeat(2000),
          },
        },
      }) + '\\n');
    } else if (name === 'verify_state' && a && a.test_mode === 'bulk') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'Verified bulk' }],
          structuredContent: {
            a_bulk_matches: 'HEAD_ROW_0_' + 'X'.repeat(14500) + '_TAIL_ROW_FINAL',
            status: 'matched',
            next_call: 'click_ok',
            error: 'minor_warn',
          },
        },
      }) + '\\n');
    } else if (name === 'verify_state') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'Verified' }],
          structuredContent: { status: 'matched', matches: [{ label: '84' }] },
        },
      }) + '\\n');
    } else if (name === 'run_steps' && a && Array.isArray(a.steps) && a.steps.length > 0) {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'run_steps ok' }],
        },
      }) + '\\n');
    } else if (name === 'run_steps') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        error: { code: -32000, message: 'Step failed' },
      }) + '\\n');
    } else {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: 'ok' }] } }) + '\\n');
    }
  }
});
`, 'utf8');

fs.writeFileSync(mockOverlayPath, `
import fs from 'node:fs';
import readline from 'node:readline';
const logPath = process.env.TEST_OVERLAY_LOG;
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  if (!line.trim()) return;
  fs.appendFileSync(logPath, line.trim() + '\\n', 'utf8');
  const msg = JSON.parse(line);
  if (msg.cmd === 'quit') process.exit(0);
});
`, 'utf8');

const child = spawn(process.execPath, [wrapperPath, 'mcp'], {
  stdio: ['pipe', 'pipe', 'pipe'],
  env: {
    ...process.env,
    AGY_CUA_BIN: mockCuaPath,
    AGY_OVERLAY_BIN: mockOverlayPath,
    AGY_BORDER_ENABLED: 'true',
    AGY_BORDER_COLOR: '#38BDF8',
    AGY_BORDER_LABEL: 'Antigravity',
    AGY_BORDER_IDLE_MS: '3500',
    AGY_COMPACT_TOOLS: 'true',
    TEST_OVERLAY_LOG: overlayLogPath,
  },
});

const responses = [];
let buf = '';
child.stdout.on('data', (d) => {
  buf += d.toString('utf8');
  let idx;
  while ((idx = buf.indexOf('\n')) !== -1) {
    const l = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (l) responses.push(JSON.parse(l));
  }
});

function sendRpc(obj) {
  child.stdin.write(JSON.stringify(obj) + '\n');
}

async function waitForCount(n) {
  const deadline = Date.now() + 4000;
  while (responses.length < n && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.ok(responses.length >= n, `Expected ${n} responses, got ${responses.length}`);
}

sendRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
await waitForCount(1);
assert.equal(responses[0].result.serverInfo.name, 'mock-cua');
console.log('[PASS] 01_initialize_passthrough');

sendRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
await waitForCount(2);
const listedTools = responses[1].result.tools;
const listedNames = listedTools.map((t) => t.name);
assert.ok(
  listedNames.includes('list_windows') && listedNames.includes('click') && listedNames.includes('run_steps') && listedNames.includes('run_script'),
  'Core desktop tools must remain in tools/list'
);
for (const hidden of ['get_browser_state', 'browser_prepare', 'browser_navigate', 'page', 'start_recording', 'replay_trajectory', 'install_ffmpeg', 'parse_visual_regions']) {
  assert.ok(!listedNames.includes(hidden), `Tool ${hidden} should be filtered from desktop tools/list`);
}
const clickTool = listedTools.find((t) => t.name === 'click');
assert.ok(clickTool.description.length <= 420, `Expected trimmed description <= 420 chars, got ${clickTool.description.length}`);
console.log('[PASS] 02_desktop_tools_list_filters_browser_and_bloat');

sendRpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_windows', arguments: {} } });
await waitForCount(3);
console.log('[PASS] 03_list_windows_indexes_pids_silently');

sendRpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_window_state', arguments: { pid: 7832, window_id: 591030 } } });
await waitForCount(4);
const winTexts = (responses[3].result.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
assert.ok(!winTexts.includes('[structuredContent]'), 'get_window_state should NOT duplicate structuredContent');
console.log('[PASS] 04_get_window_state_caches_snapshot_without_sc_duplication');

const demoElementRef = ['s00000001', '29'].join(':');
sendRpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'click', arguments: { element_token: demoElementRef } } });
await waitForCount(5);
const clickTexts = (responses[4].result.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
assert.ok(!clickTexts.includes('[structuredContent]'), 'Simple click ok should NOT mirror redundant structuredContent');
console.log('[PASS] 05_element_token_resolves_hwnd_and_skips_redundant_sc');

sendRpc({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'verify_state', arguments: { pid: 7832, window_id: 591030 } } });
await waitForCount(6);
const verifyTexts = (responses[5].result.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
assert.ok(verifyTexts.includes('[structuredContent]') && verifyTexts.includes('matched'), 'verify_state must mirror structuredContent');
console.log('[PASS] 06_verify_state_mirrors_structured_content');

sendRpc({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'run_steps', arguments: { pid: 7832, window_id: 591030, steps: [] } } });
await waitForCount(7);
assert.ok(responses[6].error, 'Expected error response passthrough');
console.log('[PASS] 07_error_response_passthrough_and_hides_overlay');

sendRpc({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'end_session', arguments: {} } });
await waitForCount(8);
console.log('[PASS] 08_end_session_emits_hide');

// Test 10: looksLikeBase64Blob preserves plain-text *data* fields while omitting real base64
sendRpc({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'get_session', arguments: { session: 's1' } } });
await waitForCount(9);
const sessionScText = (responses[8].result.content || []).find((c) => c.type === 'text' && c.text.startsWith('[structuredContent]\n')).text.slice('[structuredContent]\n'.length);
const sessionSc = JSON.parse(sessionScText);
assert.ok(typeof sessionSc.table_data === 'string' && sessionSc.table_data.includes('Metric=42.5'), 'Expected plain-text table_data preserved');
assert.equal(sessionSc.screenshot_data, '[omitted base64]');
assert.equal(sessionSc.image_base64, '[omitted base64]');
console.log('[PASS] 10_sanitize_base64_only_not_plain_data_fields');

// Test 11: maybeMirrorStructuredContent puts priority fields first and uses head+tail truncation
sendRpc({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'verify_state', arguments: { pid: 7832, window_id: 591030, test_mode: 'bulk' } } });
await waitForCount(10);
const bulkScText = (responses[9].result.content || []).find((c) => c.type === 'text' && c.text.startsWith('[structuredContent]\n')).text;
assert.ok(bulkScText.includes('"status":"matched"') && bulkScText.includes('"next_call":"click_ok"') && bulkScText.includes('"error":"minor_warn"'), 'Expected priority keys placed first and preserved');
assert.ok(bulkScText.includes('HEAD_ROW_0_') && bulkScText.includes('_TAIL_ROW_FINAL'), 'Expected head+tail truncation to preserve both ends');
console.log('[PASS] 11_structured_content_priority_keys_and_head_tail_truncation');

// Test 12: resolveHwndFromArgs resolves HWND from run_steps shorthand even when first key is expect/primitive
sendRpc({
  jsonrpc: '2.0',
  id: 11,
  method: 'tools/call',
  params: {
    name: 'run_steps',
    arguments: {
      steps: [{ expect: [{ text: 'Ready' }], click: { window_id: 777123, x: 10, y: 10 } }],
    },
  },
});
await waitForCount(11);
console.log('[PASS] 12_run_steps_nested_shorthand_hwnd_dispatched');

// Test 13: Flexible snapshot_id fallback extraction for element_token overlay lookup
sendRpc({ jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'get_window_state', arguments: { pid: 9911, window_id: 888456, test_mode: 'text_snap' } } });
await waitForCount(12);
sendRpc({ jsonrpc: '2.0', id: 13, method: 'tools/call', params: { name: 'click', arguments: { element_token: 'snap_win_42:7' } } });
await waitForCount(13);
console.log('[PASS] 13_flexible_snapshot_id_fallback_dispatched');

child.stdin.end();
const exitCode = await new Promise((resolve) => child.on('exit', resolve));
assert.equal(exitCode, 0, `Expected wrapper exit 0, got ${exitCode}`);

const overlayEvents = fs.readFileSync(overlayLogPath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
assert.ok(overlayEvents.some((e) => e.cmd === 'show' && e.hwnd === 591030 && e.label === 'Antigravity' && e.isBrowser === false), 'Missing desktop show event for 591030');
assert.ok(overlayEvents.some((e) => e.cmd === 'show' && e.hwnd === 777123), 'Missing run_steps shorthand show event for 777123');
assert.ok(overlayEvents.some((e) => e.cmd === 'show' && e.hwnd === 888456), 'Missing flexible snapshot_id show event for 888456');
const hideCount = overlayEvents.filter((e) => e.cmd === 'hide').length;
assert.ok(hideCount >= 2, `Expected >=2 hide events (error + end_session), got ${hideCount}`);
assert.ok(overlayEvents.some((e) => e.cmd === 'quit'), 'Missing quit event on EOF');
console.log('[PASS] 09_overlay_desktop_events_verified');

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('SUMMARY: passed=13 failed=0');
