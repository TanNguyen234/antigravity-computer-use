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
    const { name } = req.params;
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
    } else if (name === 'verify_state') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'Verified' }],
          structuredContent: { status: 'matched', matches: [{ label: '84' }] },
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

child.stdin.end();
const exitCode = await new Promise((resolve) => child.on('exit', resolve));
assert.equal(exitCode, 0, `Expected wrapper exit 0, got ${exitCode}`);

const overlayEvents = fs.readFileSync(overlayLogPath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
assert.ok(overlayEvents.some((e) => e.cmd === 'show' && e.hwnd === 591030 && e.label === 'Antigravity' && e.isBrowser === false), 'Missing desktop show event for 591030');
const hideCount = overlayEvents.filter((e) => e.cmd === 'hide').length;
assert.ok(hideCount >= 2, `Expected >=2 hide events (error + end_session), got ${hideCount}`);
assert.ok(overlayEvents.some((e) => e.cmd === 'quit'), 'Missing quit event on EOF');
console.log('[PASS] 09_overlay_desktop_events_verified');

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('SUMMARY: passed=9 failed=0');
