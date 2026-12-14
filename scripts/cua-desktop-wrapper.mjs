// Desktop-scoped MCP stdio wrapper for cua-driver:
// 1. Cross-platform cua-driver discovery (AGY_CUA_BIN -> PATH -> OS default locations).
// 2. Drives the Win32 Style-A glass border overlay (auto-compiled on Windows via csc.exe into cache; graceful no-op on macOS/Linux).
// 3. Filters out browser_* tools and bloat tools (63 -> 36 desktop tools) & trims verbose macOS descriptions.
// 4. Mirrors high-value structuredContent (verify_state, sessions, errors) without duplicating get_window_state.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OVERLAY_CS_PATH = path.join(__dirname, 'overlay', 'agy-border-overlay.cs');
const PREBUILT_OVERLAY_EXE = path.join(__dirname, 'overlay', 'agy-border-overlay.exe');

const borderEnabled = !['false', '0', 'off'].includes(String(process.env.AGY_BORDER_ENABLED || 'true').toLowerCase());
const borderColor = process.env.AGY_BORDER_COLOR || '#38BDF8';
const borderColorEnd = process.env.AGY_BORDER_COLOR_END || '#6366F1';
const borderBadge = process.env.AGY_BORDER_BADGE || 'true';
const borderBadgePos = process.env.AGY_BORDER_BADGE_POS || 'bottom-right';
const borderFgOnly = process.env.AGY_BORDER_FOREGROUND_ONLY || 'false';
const baseLabel = (process.env.AGY_BORDER_LABEL || 'Antigravity').trim() || 'Antigravity';
const idleMs = Math.max(500, parseInt(process.env.AGY_BORDER_IDLE_MS || '30000', 10) || 30000);
const COMPILE_RETRY_COOLDOWN_MS = 30000;
const compactTools = !['false', '0', 'off'].includes(String(process.env.AGY_COMPACT_TOOLS || 'true').toLowerCase());
const scMaxChars = Math.max(2000, parseInt(process.env.AGY_SC_MAX_CHARS || '12000', 10) || 12000);

/**
 * Resolve the cua-driver executable across platforms without hardcoded user paths.
 */
function resolveCuaBin() {
  if (process.env.AGY_CUA_BIN && process.env.AGY_CUA_BIN.trim()) {
    return process.env.AGY_CUA_BIN.trim();
  }
  const exeName = process.platform === 'win32' ? 'cua-driver.exe' : 'cua-driver';
  const pathEnv = process.env.PATH || '';
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, exeName);
    if (fs.existsSync(candidate)) return candidate;
  }
  const home = os.homedir();
  const candidates = process.platform === 'win32'
    ? [
        path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Programs', 'Cua', 'cua-driver', 'bin', 'cua-driver.exe'),
        path.join(home, '.local', 'bin', 'cua-driver.exe'),
      ]
    : [
        path.join(home, '.local', 'bin', 'cua-driver'),
        '/opt/homebrew/bin/cua-driver',
        '/usr/local/bin/cua-driver',
      ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return '';
}

function findWindowsCsc() {
  if (process.platform !== 'win32') return '';
  const winDir = process.env.WINDIR || 'C:\\Windows';
  const candidates = [
    path.join(winDir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(winDir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return '';
}

let cachedOverlayExePath = null;
let overlayCompileAttemptedAt = 0;
let overlayCompileInFlight = false;
let pendingOverlayAfterCompile = null;
let pendingOverlayAfterCompileAt = 0;

function getCachedOverlayExePath() {
  if (cachedOverlayExePath) return cachedOverlayExePath;
  if (!fs.existsSync(OVERLAY_CS_PATH)) return '';
  const src = fs.readFileSync(OVERLAY_CS_PATH);
  const hash = crypto.createHash('sha256').update(src).digest('hex').slice(0, 12);
  const baseDir = process.env.PLUGIN_DATA && process.env.PLUGIN_DATA.trim()
    ? path.join(process.env.PLUGIN_DATA.trim(), 'overlay-cache')
    : path.join(os.tmpdir(), 'agy-border-cache');
  cachedOverlayExePath = path.join(baseDir, `agy-border-overlay-${hash}.exe`);
  return cachedOverlayExePath;
}

function triggerOverlayCompileAsync() {
  if (overlayCompileInFlight || process.platform !== 'win32') return;
  if (overlayCompileAttemptedAt && (Date.now() - overlayCompileAttemptedAt) < COMPILE_RETRY_COOLDOWN_MS) {
    return;
  }
  overlayCompileAttemptedAt = Date.now();
  const csc = findWindowsCsc();
  const outExe = getCachedOverlayExePath();
  if (!csc || !outExe || !fs.existsSync(OVERLAY_CS_PATH)) return;

  try {
    fs.mkdirSync(path.dirname(outExe), { recursive: true });
    const tmpExe = `${outExe}.tmp-${process.pid}.exe`;
    overlayCompileInFlight = true;
    const compiler = spawn(csc, [
      '/nologo',
      '/target:winexe',
      '/optimize+',
      '/r:System.Drawing.dll',
      '/r:System.Windows.Forms.dll',
      `/out:${tmpExe}`,
      OVERLAY_CS_PATH,
    ], { stdio: 'ignore', windowsHide: true });
    compiler.on('exit', (code) => {
      overlayCompileInFlight = false;
      if (code === 0 && fs.existsSync(tmpExe)) {
        try {
          if (!fs.existsSync(outExe)) {
            fs.renameSync(tmpExe, outExe);
          } else {
            fs.unlinkSync(tmpExe);
          }
        } catch { /* ignore rename race */ }
        if (
          pendingOverlayAfterCompile &&
          !shuttingDown &&
          (Date.now() - pendingOverlayAfterCompileAt) < 15000
        ) {
          const replayObj = pendingOverlayAfterCompile;
          pendingOverlayAfterCompile = null;
          sendOverlay(replayObj);
        }
      } else {
        try { if (fs.existsSync(tmpExe)) fs.unlinkSync(tmpExe); } catch { /* ignore */ }
      }
    });
    compiler.on('error', () => { overlayCompileInFlight = false; });
  } catch {
    overlayCompileInFlight = false;
  }
}

function resolveOverlayBin() {
  if (process.env.AGY_OVERLAY_BIN && process.env.AGY_OVERLAY_BIN.trim()) {
    return process.env.AGY_OVERLAY_BIN.trim();
  }
  if (process.platform !== 'win32') return '';
  if (fs.existsSync(PREBUILT_OVERLAY_EXE)) return PREBUILT_OVERLAY_EXE;
  const cached = getCachedOverlayExePath();
  if (cached && fs.existsSync(cached)) return cached;
  triggerOverlayCompileAsync();
  return '';
}

function spawnTarget(binPath, args, opts) {
  if (binPath.toLowerCase().endsWith('.mjs')) {
    return spawn(process.execPath, [binPath, ...args], opts);
  }
  return spawn(binPath, args, opts);
}

const cuaBin = resolveCuaBin();
if (!cuaBin) {
  const hint = process.platform === 'win32'
    ? 'Install via PowerShell: irm https://cua.ai/driver/install.ps1 | iex'
    : 'Install via shell: /bin/bash -c "$(curl -fsSL https://cua.ai/driver/install.sh)"';
  process.stderr.write(
    `[antigravity-computer-use] cua-driver executable not found in PATH or default install paths. ${hint} (or set AGY_CUA_BIN).\n`
  );
  process.exit(1);
}

const cuaArgs = process.argv.slice(2);
const cua = spawnTarget(cuaBin, cuaArgs, {
  stdio: ['pipe', 'pipe', 'inherit'],
  windowsHide: true,
});

let overlay = null;
let shuttingDown = false;

function ensureOverlay() {
  if (!borderEnabled || shuttingDown) return null;
  if (overlay && overlay.exitCode === null && !overlay.killed) {
    return overlay;
  }
  const overlayBin = resolveOverlayBin();
  if (!overlayBin || !fs.existsSync(overlayBin)) return null;
  try {
    overlay = spawnTarget(overlayBin, [], {
      stdio: ['pipe', 'ignore', 'ignore'],
      windowsHide: true,
      env: {
        ...process.env,
        AGY_BORDER_COLOR: borderColor,
        AGY_BORDER_COLOR_END: borderColorEnd,
        AGY_BORDER_BADGE: borderBadge,
        AGY_BORDER_BADGE_POS: borderBadgePos,
        AGY_BORDER_FOREGROUND_ONLY: borderFgOnly,
        AGY_BORDER_LABEL: baseLabel,
      },
    });
    overlay.on('error', () => { overlay = null; });
    overlay.on('exit', () => { overlay = null; });
    if (overlay.stdin) {
      overlay.stdin.on('error', () => {});
    }
    return overlay;
  } catch {
    overlay = null;
    return null;
  }
}

function sendOverlay(obj) {
  if (!borderEnabled) return;
  if (obj.cmd === 'show') {
    pendingOverlayAfterCompile = obj;
    pendingOverlayAfterCompileAt = Date.now();
  } else if (obj.cmd === 'hide' || obj.cmd === 'quit') {
    pendingOverlayAfterCompile = null;
  }
  const ov = obj.cmd === 'quit' ? overlay : ensureOverlay();
  if (!ov || !ov.stdin || ov.stdin.destroyed || !ov.stdin.writable) return;
  try {
    ov.stdin.write(JSON.stringify(obj) + '\n');
  } catch { /* never disrupt MCP */ }
}

const MAX_CACHE = 256;
function lruSet(map, key, val) {
  if (key === undefined || key === null || key === '') return;
  if (map.has(key)) map.delete(key);
  else if (map.size >= MAX_CACHE) {
    const firstKey = map.keys().next().value;
    map.delete(firstKey);
  }
  map.set(key, val);
}

const pendingCalls = new Map();
const pidToHwnd = new Map();
const snapshotIdToHwnd = new Map();
let lastActiveHwnd = 0;

function toPositiveInt(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

const NO_BORDER_TOOLS = new Set([
  'list_apps', 'list_windows', 'health_report', 'get_config', 'set_config',
  'get_guide', 'check_for_update', 'check_permissions', 'get_agent_cursor_state',
  'get_screen_size', 'get_desktop_state', 'get_cursor_position',
  'get_recording_state', 'start_session', 'get_session', 'list_sessions',
]);

// Hide browser tools (owned by antigravity-browser-use) and unused recording/cursor bloat tools
const HIDDEN_DESKTOP_TOOLS = new Set([
  'page', 'get_browser_state', 'browser_prepare', 'browser_navigate',
  'browser_motion_policy', 'browser_click', 'browser_type', 'browser_select',
  'browser_dialog', 'browser_set_input_files', 'browser_download', 'browser_pointer',
  'start_recording', 'stop_recording', 'get_recording_state', 'replay_trajectory',
  'install_ffmpeg', 'install_extension', 'check_for_update', 'parse_visual_regions',
  'set_agent_cursor_enabled', 'set_agent_cursor_motion', 'set_agent_cursor_theme',
  'set_agent_cursor_badge', 'get_agent_cursor_state', 'debug_window_info', 'get_guide',
]);

function resolveHwndFromStep(step, depth) {
  if (!step || typeof step !== 'object' || Array.isArray(step) || depth > 4) return 0;
  let hwnd = resolveHwndFromArgs('', step, depth + 1);
  if (hwnd) return hwnd;
  if (step.args && typeof step.args === 'object') {
    hwnd = resolveHwndFromArgs('', step.args, depth + 1);
    if (hwnd) return hwnd;
  }
  for (const val of Object.values(step)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      hwnd = resolveHwndFromArgs('', val, depth + 1);
      if (hwnd) return hwnd;
    }
  }
  return 0;
}

function resolveHwndFromArgs(toolName, args, depth = 0) {
  if (!args || typeof args !== 'object' || depth > 4) return 0;
  let hwnd = toPositiveInt(args.window_id) || (args.target ? toPositiveInt(args.target.window_id) : 0);
  if (!hwnd && typeof args.element_token === 'string') {
    const snap = args.element_token.split(':')[0];
    hwnd = snapshotIdToHwnd.get(snap) || 0;
  }
  if (!hwnd && args.pid) {
    hwnd = pidToHwnd.get(toPositiveInt(args.pid)) || 0;
  }
  if (!hwnd && Array.isArray(args.steps)) {
    for (const st of args.steps) {
      hwnd = resolveHwndFromStep(st, depth);
      if (hwnd) break;
    }
  }
  if (!hwnd && depth === 0 && (toolName === 'run_steps' || toolName === 'run_script')) {
    hwnd = lastActiveHwnd;
  }
  return hwnd;
}

function handleClientMsg(msg) {
  if (!msg || typeof msg !== 'object') return false;

  if (msg.method === 'tools/list' && msg.id !== undefined && msg.id !== null) {
    lruSet(pendingCalls, msg.id, { method: 'tools/list', toolName: '', args: {} });
    return false;
  }

  if (msg.method === 'tools/call' && msg.params && typeof msg.params.name === 'string') {
    const toolName = msg.params.name;
    if (!msg.params.arguments || typeof msg.params.arguments !== 'object') {
      msg.params.arguments = {};
    }
    const args = msg.params.arguments;

    if (msg.id !== undefined && msg.id !== null) {
      lruSet(pendingCalls, msg.id, { method: 'tools/call', toolName, args });
    }
    if (toolName === 'end_session') {
      sendOverlay({ cmd: 'hide' });
      return false;
    }
    if (NO_BORDER_TOOLS.has(toolName)) return false;

    const hwnd = resolveHwndFromArgs(toolName, args);
    if (hwnd > 0) {
      lastActiveHwnd = hwnd;
      sendOverlay({
        cmd: 'show',
        hwnd,
        label: baseLabel,
        ttlMs: 30000,
        isBrowser: false,
        expectedTitle: '',
      });
    }
  }
  return false;
}

function extractResultText(result) {
  if (!result || !Array.isArray(result.content)) return '';
  return result.content
    .filter((c) => c && c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text)
    .join('\n');
}

function tryParseJson(str) {
  if (typeof str !== 'string') return null;
  const t = str.trim();
  if (!t.startsWith('{') && !t.startsWith('[')) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

function indexWindowEntry(win) {
  if (!win || typeof win !== 'object') return;
  const hwnd = toPositiveInt(win.window_id);
  const pid = toPositiveInt(win.pid) || toPositiveInt(win.launched_pid) || toPositiveInt(win.app_pid);
  if (hwnd && pid) {
    lruSet(pidToHwnd, pid, hwnd);
  }
}

function indexWindowsFromPayload(obj) {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    for (const item of obj) indexWindowEntry(item);
    return;
  }
  indexWindowEntry(obj);
  if (Array.isArray(obj.windows)) {
    for (const w of obj.windows) indexWindowEntry(w);
  }
  if (obj.window && typeof obj.window === 'object') {
    indexWindowEntry(obj.window);
  }
}

function trimToolDescription(desc) {
  if (typeof desc !== 'string' || desc.length <= 360) return desc;
  const cleaned = desc.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 360) return cleaned;
  const sentences = cleaned.split(/(?<=[.!?])\s+/);
  let out = '';
  for (const s of sentences) {
    if (/\bmacOS\b|\bAppleScript\b|\bSpaces\b/i.test(s) && out.length > 60) continue;
    if (out.length + s.length + 1 <= 360) {
      out = out ? `${out} ${s}` : s;
    } else if (!out) {
      out = s.slice(0, 357) + '...';
      break;
    } else {
      break;
    }
  }
  return out.length > 380 ? out.slice(0, 377) + '...' : out;
}

function maybeCompactToolsList(msg) {
  if (!compactTools || !msg || !msg.result || !Array.isArray(msg.result.tools)) return false;
  const origLen = msg.result.tools.length;
  const filtered = [];
  let changed = false;
  for (const t of msg.result.tools) {
    if (!t || typeof t !== 'object') continue;
    if (HIDDEN_DESKTOP_TOOLS.has(t.name)) {
      changed = true;
      continue;
    }
    const trimmedDesc = trimToolDescription(t.description);
    if (trimmedDesc !== t.description) {
      changed = true;
      filtered.push({ ...t, description: trimmedDesc });
    } else {
      filtered.push(t);
    }
  }
  if (changed || filtered.length !== origLen) {
    msg.result.tools = filtered;
    return true;
  }
  return false;
}

function handleServerMsg(msg) {
  if (!msg || typeof msg !== 'object' || msg.id === undefined || msg.id === null) return null;
  const pending = pendingCalls.get(msg.id);
  if (!pending) return null;
  pendingCalls.delete(msg.id);

  if (pending.method === 'tools/list') {
    return { kind: 'tools/list' };
  }

  const { toolName, args } = pending;
  if (toolName === 'end_session') return { kind: 'tools/call', toolName };

  if (msg.error || !msg.result || msg.result.isError) {
    if (!NO_BORDER_TOOLS.has(toolName)) {
      sendOverlay({ cmd: 'hide' });
    }
    return { kind: 'tools/call', toolName };
  }

  const sc = msg.result.structuredContent && typeof msg.result.structuredContent === 'object'
    ? msg.result.structuredContent
    : null;
  const txt = extractResultText(msg.result);
  const parsedTxt = tryParseJson(txt);

  indexWindowsFromPayload(sc);
  indexWindowsFromPayload(parsedTxt);

  if (NO_BORDER_TOOLS.has(toolName)) return { kind: 'tools/call', toolName };

  let hwnd = resolveHwndFromArgs(toolName, args);
  let pid = toPositiveInt(args && (args.pid || (args.target && args.target.pid)));
  let snap = '';

  const collectFromObj = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    if (!hwnd) {
      hwnd = toPositiveInt(obj.window_id) || (obj.window ? toPositiveInt(obj.window.window_id) : 0);
    }
    if (!hwnd && Array.isArray(obj.windows) && obj.windows.length >= 1) {
      hwnd = toPositiveInt(obj.windows[0].window_id) || 0;
    }
    if (!pid) {
      pid = toPositiveInt(obj.pid) || (obj.window ? toPositiveInt(obj.window.pid) : 0);
    }
    if (!pid && Array.isArray(obj.windows) && obj.windows.length >= 1) {
      pid = toPositiveInt(obj.windows[0].pid) || 0;
    }
    if (!snap && typeof obj.snapshot_id === 'string') snap = obj.snapshot_id;
  };

  collectFromObj(sc);
  collectFromObj(parsedTxt);

  if (!hwnd) {
    const mWin = txt.match(/"?window_id"?\s*[=:]\s*(\d+)/) || txt.match(/\[window_id:\s*(\d+)\]/);
    if (mWin) hwnd = toPositiveInt(mWin[1]);
  }
  if (!pid) {
    const mPid = txt.match(/"?pid"?\s*[=:]\s*(\d+)/) || txt.match(/\(pid\s+(\d+)\)/);
    if (mPid) pid = toPositiveInt(mPid[1]);
  }
  if (!snap) {
    const mSnap = txt.match(/"?snapshot_id"?\s*[=:]\s*"?([a-zA-Z0-9_-]{2,48})"?/i);
    if (mSnap) snap = mSnap[1];
  }

  if (!hwnd && pid) {
    hwnd = pidToHwnd.get(pid) || 0;
  }

  if (hwnd > 0) {
    if (snap) lruSet(snapshotIdToHwnd, snap, hwnd);
    if (pid) lruSet(pidToHwnd, pid, hwnd);
    lastActiveHwnd = hwnd;
    sendOverlay({
      cmd: 'show',
      hwnd,
      label: baseLabel,
      ttlMs: idleMs,
      isBrowser: false,
      expectedTitle: '',
    });
  }
  return { kind: 'tools/call', toolName };
}

const ALWAYS_MIRROR_SC_TOOLS = new Set([
  'list_sessions', 'get_session', 'start_session', 'verify_state',
]);

const HIGH_VALUE_SC_KEYS = [
  'next_call', 'error', 'refusal', 'elements', 'matches',
];

const SC_PRIORITY_KEYS = [
  'status', 'ok', 'error', 'refusal', 'next_call',
  'window_id', 'pid', 'snapshot_id', 'session',
];

function looksLikeBase64Blob(str, keyHint = '') {
  if (typeof str !== 'string' || str.length <= 1500) return false;
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(str)) return true;
  if (/image|screenshot|png|jpeg|jpg|webp|base64|data/i.test(keyHint)) {
    const sample = str.slice(0, 512).replace(/[\r\n]/g, '');
    return sample.length >= 256 && /^[A-Za-z0-9+/=_-]+$/.test(sample);
  }
  return false;
}

function sanitizeStructuredContent(value, keyHint = '') {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string') {
    if (value.length === 0) return undefined;
    if (looksLikeBase64Blob(value, keyHint)) {
      return '[omitted base64]';
    }
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return undefined;
    const arr = value
      .map((item) => sanitizeStructuredContent(item, keyHint))
      .filter((item) => item !== undefined);
    return arr.length > 0 ? arr : undefined;
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const cleaned = sanitizeStructuredContent(v, k);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }
  return value;
}

function reorderPriorityKeys(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  const out = {};
  for (const k of SC_PRIORITY_KEYS) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) {
      out[k] = obj[k];
    }
  }
  for (const [k, v] of Object.entries(obj)) {
    if (!Object.prototype.hasOwnProperty.call(out, k)) {
      out[k] = v;
    }
  }
  return out;
}

function hasHighValueScFields(sc) {
  if (!sc || typeof sc !== 'object') return false;
  for (const k of HIGH_VALUE_SC_KEYS) {
    if (sc[k] !== undefined && sc[k] !== null && sc[k] !== '') {
      return true;
    }
  }
  return false;
}

function maybeMirrorStructuredContent(msg, toolName) {
  if (!msg || !msg.result || !msg.result.structuredContent || typeof msg.result.structuredContent !== 'object') {
    return false;
  }
  if (toolName === 'get_window_state' || toolName === 'get_desktop_state') {
    return false;
  }
  const existingText = extractResultText(msg.result);
  if (existingText.includes('[structuredContent]')) return false;

  const sc = msg.result.structuredContent;
  const shouldMirror = ALWAYS_MIRROR_SC_TOOLS.has(toolName) || hasHighValueScFields(sc);
  if (!shouldMirror) return false;

  const sanitized = sanitizeStructuredContent(sc);
  if (!sanitized) return false;
  let scJson = JSON.stringify(reorderPriorityKeys(sanitized));
  if (scJson.length > scMaxChars) {
    const markerReserve = 120;
    const budget = Math.max(1000, scMaxChars - markerReserve);
    const headLen = Math.floor(budget * 0.4);
    const tailLen = budget - headLen;
    const omitted = scJson.length - headLen - tailLen;
    scJson = `${scJson.slice(0, headLen)}\n... [truncated ${omitted} middle chars of ${scJson.length} total; head=${headLen}, tail=${tailLen}] ...\n${scJson.slice(-tailLen)}`;
  }

  if (!Array.isArray(msg.result.content)) {
    msg.result.content = [];
  }
  msg.result.content.push({ type: 'text', text: '[structuredContent]\n' + scJson });
  return true;
}

const stdinDecoder = new StringDecoder('utf8');
let stdinBuf = '';

function forwardClientLine(rawLine) {
  if (!cua.stdin || cua.stdin.destroyed) return;
  const trimmed = rawLine.trim();
  if (trimmed.startsWith('{')) {
    try {
      const msg = JSON.parse(trimmed);
      const mutated = handleClientMsg(msg);
      if (mutated) {
        cua.stdin.write(JSON.stringify(msg) + '\n');
        return;
      }
    } catch { /* forward raw line untouched */ }
  }
  cua.stdin.write(rawLine + '\n');
}

const stdoutDecoder = new StringDecoder('utf8');
let stdoutBuf = '';

function forwardServerLine(rawLine) {
  const trimmed = rawLine.trim();
  if (trimmed.startsWith('{')) {
    try {
      const msg = JSON.parse(trimmed);
      const info = handleServerMsg(msg);
      if (info && info.kind === 'tools/list' && maybeCompactToolsList(msg)) {
        process.stdout.write(JSON.stringify(msg) + '\n');
        return;
      }
      if (info && info.kind === 'tools/call' && maybeMirrorStructuredContent(msg, info.toolName)) {
        process.stdout.write(JSON.stringify(msg) + '\n');
        return;
      }
    } catch { /* fall back to raw pass-through */ }
  }
  process.stdout.write(rawLine + '\n');
}

process.stdin.on('data', (chunk) => {
  stdinBuf += stdinDecoder.write(chunk);
  let idx;
  while ((idx = stdinBuf.indexOf('\n')) !== -1) {
    const rawLine = stdinBuf.slice(0, idx).replace(/\r$/, '');
    stdinBuf = stdinBuf.slice(idx + 1);
    forwardClientLine(rawLine);
  }
});

process.stdin.on('end', () => {
  stdinBuf += stdinDecoder.end();
  if (stdinBuf.length > 0 && cua.stdin && !cua.stdin.destroyed) {
    forwardClientLine(stdinBuf.replace(/\r$/, ''));
    stdinBuf = '';
  }
  if (cua.stdin && !cua.stdin.destroyed) {
    try { cua.stdin.end(); } catch { }
  }
  sendOverlay({ cmd: 'quit' });
});

cua.stdout.on('data', (chunk) => {
  stdoutBuf += stdoutDecoder.write(chunk);
  let idx;
  while ((idx = stdoutBuf.indexOf('\n')) !== -1) {
    const rawLine = stdoutBuf.slice(0, idx).replace(/\r$/, '');
    stdoutBuf = stdoutBuf.slice(idx + 1);
    forwardServerLine(rawLine);
  }
});

cua.stdout.on('end', () => {
  stdoutBuf += stdoutDecoder.end();
  if (stdoutBuf.length > 0) {
    const trimmed = stdoutBuf.trim();
    if (trimmed.startsWith('{')) {
      try {
        const msg = JSON.parse(trimmed);
        const info = handleServerMsg(msg);
        if (info && info.kind === 'tools/list' && maybeCompactToolsList(msg)) {
          process.stdout.write(JSON.stringify(msg) + '\n');
          stdoutBuf = '';
          return;
        }
        if (info && info.kind === 'tools/call' && maybeMirrorStructuredContent(msg, info.toolName)) {
          process.stdout.write(JSON.stringify(msg) + '\n');
          stdoutBuf = '';
          return;
        }
      } catch { /* pass residual untouched */ }
    }
    process.stdout.write(stdoutBuf);
    stdoutBuf = '';
  }
});

function cleanup(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  sendOverlay({ cmd: 'quit' });
  const ovRef = overlay;
  setTimeout(() => {
    if (ovRef && ovRef.exitCode === null) {
      try { ovRef.kill(); } catch { }
    }
    process.exit(exitCode);
  }, 200).unref();
  if (!ovRef || ovRef.exitCode !== null) {
    process.exit(exitCode);
  }
}

cua.on('error', (err) => {
  process.stderr.write(`cua-desktop-wrapper failed to spawn cua-driver: ${err.message}\n`);
  cleanup(1);
});

cua.on('exit', (code) => {
  cleanup(code === null ? 0 : code);
});

process.on('SIGINT', () => cleanup(0));
process.on('SIGTERM', () => cleanup(0));
