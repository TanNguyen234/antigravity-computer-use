// Conversation grant store & Desktop Computer-Use invocation classifier
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const GRANT_TTL_MS = 24 * 60 * 60 * 1000;

export function getGrantDir() {
  if (process.env.PLUGIN_DATA && process.env.PLUGIN_DATA.trim()) {
    return path.join(process.env.PLUGIN_DATA.trim(), 'computer-use-grants');
  }
  return path.join(os.tmpdir(), 'agy-computer-use-grants');
}

export function extractConversationId(payload) {
  if (!payload || typeof payload !== 'object') return '';
  if (typeof payload.conversationId === 'string' && payload.conversationId) return payload.conversationId;
  if (typeof payload.conversation_id === 'string' && payload.conversation_id) return payload.conversation_id;
  return '';
}

export function isFailedToolResult(payload) {
  if (!payload || typeof payload !== 'object') return true;
  if (payload.error) return true;
  const res = payload.result || payload.toolResult || payload.output;
  if (res && typeof res === 'object') {
    if (res.isError === true) return true;
    const sc = res.structuredContent;
    if (sc && typeof sc === 'object') {
      if (sc.status === 'refused' || sc.effect === 'refused' || sc.error || sc.refusal) return true;
    }
    if (Array.isArray(res.content)) {
      for (const item of res.content) {
        if (item && typeof item.text === 'string' && /^\s*refused\s*\(/i.test(item.text)) {
          return true;
        }
      }
    }
  }
  return false;
}

export function sanitizeConvId(convId) {
  if (typeof convId !== 'string') return null;
  const cleaned = convId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleaned.length < 4 || cleaned.length > 128) return null;
  return cleaned;
}

export function hasActiveGrant(convId) {
  const safeId = sanitizeConvId(convId);
  if (!safeId) return false;
  try {
    const marker = path.join(getGrantDir(), `${safeId}.json`);
    const st = fs.statSync(marker);
    return (Date.now() - st.mtimeMs) < GRANT_TTL_MS;
  } catch {
    return false;
  }
}

export function recordGrant(convId) {
  const safeId = sanitizeConvId(convId);
  if (!safeId) return;
  try {
    const dir = getGrantDir();
    fs.mkdirSync(dir, { recursive: true });
    const marker = path.join(dir, `${safeId}.json`);
    fs.writeFileSync(marker, JSON.stringify({ grantedAt: new Date().toISOString() }), 'utf8');
    for (const entry of fs.readdirSync(dir)) {
      if (!entry.endsWith('.json')) continue;
      const p = path.join(dir, entry);
      try {
        if ((Date.now() - fs.statSync(p).mtimeMs) >= GRANT_TTL_MS) fs.unlinkSync(p);
      } catch { /* ignore */ }
    }
  } catch { /* ignore fs errors */ }
}

export function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

export function extractComputerUseCall(payload) {
  const toolCall = payload && payload.toolCall;
  if (!toolCall) return null;
  const toolName = String(toolCall.name || '');
  const args = toolCall.args;
  if (toolName === 'call_mcp_tool') {
    const serverName = args && args.ServerName ? String(args.ServerName) : '';
    if (!/^(?:computer-use(?:$|_|-)|cua-desktop$)/i.test(serverName)) return null;
    const effectiveTool = args && args.ToolName ? String(args.ToolName) : '';
    const toolArgs = args && args.Arguments !== undefined && args.Arguments !== null ? args.Arguments : {};
    return { effectiveTool, toolArgs };
  }
  const m = toolName.match(/^mcp_(?:computer-use_(?:cua-desktop_|cua_)?|cua-desktop_)(.+)$/i);
  if (!m) return null;
  return { effectiveTool: m[1], toolArgs: args !== undefined && args !== null ? args : {} };
}

export const READ_ONLY_TOOLS = new Set([
  'list_apps', 'list_windows', 'get_window_state', 'verify_state',
  'debug_window_info', 'get_screen_size', 'get_desktop_state',
  'get_cursor_position', 'get_accessibility_tree', 'zoom',
  'parse_visual_regions', 'check_permissions', 'health_report', 'get_config',
  'get_recording_state', 'get_agent_cursor_state',
  'start_session', 'get_session', 'list_sessions', 'end_session',
  'get_guide', 'check_for_update',
  'scroll', 'move_cursor', 'set_agent_cursor_enabled',
  'set_agent_cursor_motion', 'set_agent_cursor_theme',
  'set_agent_cursor_badge',
]);

const KNOWN_STEP_ACTIONS = new Set([
  'click', 'double_click', 'right_click', 'triple_click',
  'set_value', 'type_text', 'type', 'press_key', 'press',
  'hotkey', 'scroll', 'drag', 'move_cursor',
  'launch_app', 'kill_app', 'bring_to_front',
  'run_script', 'get_window_state', 'zoom',
]);

const CHECK_ONLY_KEYS = new Set(['wait_for', 'expect', 'timeout_ms']);
const SHORTHAND_META_KEYS = new Set([
  'wait_for', 'expect', 'timeout_ms', 'args',
  'delivery_mode', 'pid', 'window_id', 'app', 'window', 'session',
]);

const POINTER_ESCALATION_TOOLS = new Set([
  'scroll', 'move_cursor', 'click', 'double_click', 'right_click',
  'drag', 'type_text', 'hotkey', 'press_key', 'run_steps', 'run_script',
]);

export const FG_RE = /(?:\\?["'])?delivery_mode(?:\\?["'])?\s*:\s*\\?["']foreground\\?["']|(?:\\?["'])?foreground_fallback(?:\\?["'])?\s*:\s*true/i;
export const DESKTOP_RE = /(?:\\?["'])?scope(?:\\?["'])?\s*:\s*\\?["']desktop\\?["']|(?:\\?["'])?kind(?:\\?["'])?\s*:\s*\\?["']desktop\\?["']/i;

function inspectEscalationProps(node) {
  let fg = false;
  let desktop = false;
  function walk(cur) {
    if (cur === null || cur === undefined || (fg && desktop)) return;
    if (Array.isArray(cur)) {
      for (const item of cur) walk(item);
      return;
    }
    if (isPlainObject(cur)) {
      for (const [k, v] of Object.entries(cur)) {
        const lk = k.toLowerCase();
        if (lk === 'delivery_mode' && typeof v === 'string' && v.toLowerCase() === 'foreground') fg = true;
        else if (lk === 'foreground_fallback' && v === true) fg = true;
        else if ((lk === 'scope' || lk === 'kind') && typeof v === 'string' && v.toLowerCase() === 'desktop') desktop = true;
        else if (lk === 'script' && typeof v === 'string') {
          if (FG_RE.test(v)) fg = true;
          if (DESKTOP_RE.test(v)) desktop = true;
        } else if (typeof v === 'object' && v !== null) {
          walk(v);
        }
      }
    }
  }
  walk(node);
  return { fg, desktop };
}

export function getRunStepToolNames(step) {
  if (!isPlainObject(step)) return ['unknown_step'];
  const props = Object.keys(step);
  if (props.length === 0) return ['unknown_step'];
  if (props.every((p) => CHECK_ONLY_KEYS.has(p))) return ['__check_only__'];

  const found = [];
  if (Object.prototype.hasOwnProperty.call(step, 'tool')) {
    const v = step.tool;
    found.push(v ? String(v) : 'unknown_step');
    for (const p of props) {
      if (p !== 'tool' && KNOWN_STEP_ACTIONS.has(p.toLowerCase())) found.push(p);
    }
    return found;
  }
  for (const p of props) {
    if (!SHORTHAND_META_KEYS.has(p)) found.push(p);
  }
  return found.length > 0 ? found : ['unknown_step'];
}

export function classifyExecution(effectiveTool, parsedArgs, argsJson) {
  const lowerTool = effectiveTool.toLowerCase();
  const isStructured = isPlainObject(parsedArgs) || Array.isArray(parsedArgs);
  const esc = isStructured
    ? inspectEscalationProps(parsedArgs)
    : { fg: FG_RE.test(argsJson), desktop: DESKTOP_RE.test(argsJson) };
  const isForegroundEscalation = lowerTool === 'bring_to_front' || esc.fg;
  const isDesktopScope = esc.desktop;

  const escalationParts = [];
  if (isForegroundEscalation) escalationParts.push('[FOREGROUND FOCUS ESCALATION]');
  if (isDesktopScope && POINTER_ESCALATION_TOOLS.has(lowerTool)) {
    escalationParts.push('[DESKTOP POINTER ESCALATION]');
  }
  const fgPrefix = escalationParts.length > 0 ? `${escalationParts.join(' ')} ` : '';

  const isPointerTool = lowerTool === 'scroll' || lowerTool === 'move_cursor';
  if (READ_ONLY_TOOLS.has(lowerTool) && !(isPointerTool && (isForegroundEscalation || isDesktopScope))) {
    return { isReadOnly: true, fgPrefix, mutatingSteps: [], stepCount: 0 };
  }

  if (lowerTool === 'run_steps') {
    if (isPlainObject(parsedArgs) && Array.isArray(parsedArgs.steps) && parsedArgs.steps.length > 0) {
      const stepList = parsedArgs.steps;
      const mutatingSteps = [];
      for (const st of stepList) {
        const stNames = getRunStepToolNames(st);
        const stEsc = isPlainObject(st) ? inspectEscalationProps(st) : { fg: false, desktop: false };
        const stEscalated = isForegroundEscalation || isDesktopScope || stEsc.fg || stEsc.desktop;
        for (const stName of stNames) {
          const lowerSt = stName.toLowerCase();
          const stReadOnly = lowerSt === '__check_only__' || READ_ONLY_TOOLS.has(lowerSt);
          const stPointerEscalated = (lowerSt === 'scroll' || lowerSt === 'move_cursor') && stEscalated;
          if (!stName || !stReadOnly || stPointerEscalated) {
            mutatingSteps.push(stName || 'unknown_step');
          }
        }
      }
      if (mutatingSteps.length === 0) {
        return { isReadOnly: true, fgPrefix, mutatingSteps: [], stepCount: stepList.length };
      }
      return { isReadOnly: false, fgPrefix, mutatingSteps, stepCount: stepList.length };
    }
    return { isReadOnly: false, fgPrefix, mutatingSteps: [], stepCount: 0 };
  }

  return { isReadOnly: false, fgPrefix, mutatingSteps: [effectiveTool], stepCount: 0 };
}
