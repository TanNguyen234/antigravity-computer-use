// PreToolUse Safety Gatekeeper for Computer-Use (Windows Desktop Cua Driver) Plugin
import fs from 'node:fs';
import {
  classifyExecution,
  extractComputerUseCall,
  extractConversationId,
  hasActiveGrant,
  isPlainObject,
} from './grant-store.mjs';

function writeDecision(decision, reason = '') {
  const res = reason ? { decision, reason } : { decision };
  process.stdout.write(JSON.stringify(res));
  process.exit(0);
}

function testNormalizedHotkeyCombo(rawCombo) {
  if (!rawCombo || typeof rawCombo !== 'string') return null;
  const tokens = rawCombo
    .toLowerCase()
    .split(/[\s+\-,]+/)
    .filter(Boolean);
  const norm = tokens.map((t) => {
    if (/^(win|windows|lwin|rwin|super|meta|cmd|command)$/.test(t)) return 'win';
    if (/^(ctrl|control|lctrl|rctrl)$/.test(t)) return 'ctrl';
    if (/^(alt|lalt|ralt|option)$/.test(t)) return 'alt';
    if (/^(shift|lshift|rshift)$/.test(t)) return 'shift';
    if (/^(del|delete)$/.test(t)) return 'delete';
    if (/^(esc|escape)$/.test(t)) return 'esc';
    return t;
  });
  const has = (k) => norm.includes(k);
  if (has('win') && has('r')) return 'Win+R';
  if (has('win') && has('x')) return 'Win+X';
  if (has('win') && has('l')) return 'Win+L';
  if (has('alt') && has('f4')) return 'Alt+F4';
  if (has('ctrl') && has('alt') && has('delete')) return 'Ctrl+Alt+Delete';
  if (has('ctrl') && has('shift') && has('esc')) return 'Ctrl+Shift+Esc';
  if (has('shift') && has('delete')) return 'Shift+Delete';
  return null;
}

function getDangerousHotkeyMatch(node) {
  const combos = [];
  function walk(cur) {
    if (cur === null || cur === undefined) return;
    if (Array.isArray(cur)) {
      for (const item of cur) walk(item);
      return;
    }
    if (isPlainObject(cur)) {
      let keysProp;
      let keyProp;
      let modProp;
      for (const [p, val] of Object.entries(cur)) {
        if (p === 'keys') keysProp = val;
        else if (p === 'key') keyProp = val;
        else if (p === 'modifiers' || p === 'modifier') modProp = val;
        else walk(val);
      }
      if (keysProp !== undefined && keysProp !== null) {
        if (typeof keysProp === 'string') combos.push(keysProp);
        else if (Array.isArray(keysProp)) combos.push(keysProp.map(String).join('+'));
      }
      if (keyProp !== undefined && keyProp !== null) {
        const parts = [];
        if (modProp !== undefined && modProp !== null) {
          if (typeof modProp === 'string') parts.push(modProp);
          else if (Array.isArray(modProp)) parts.push(...modProp.map(String));
        }
        parts.push(String(keyProp));
        combos.push(parts.join('+'));
      }
    }
  }
  walk(node);
  for (const raw of combos) {
    const hit = testNormalizedHotkeyCombo(raw);
    if (hit) return hit;
  }
  return null;
}

function getScriptDangerousHotkeyMatch(scriptText) {
  if (!scriptText || typeof scriptText !== 'string') return null;
  let m = scriptText.match(/\b(win|windows|lwin|rwin|super|meta)\s*\+\s*(r|x|l)\b/i);
  if (m) return `Win+${m[2].toUpperCase()}`;
  if (/\b(alt|lalt|ralt)\s*\+\s*f4\b/i.test(scriptText)) return 'Alt+F4';
  if (/\b(ctrl|control)\s*\+\s*alt\s*\+\s*(del|delete)\b/i.test(scriptText)) return 'Ctrl+Alt+Delete';
  if (/\b(ctrl|control)\s*\+\s*shift\s*\+\s*(esc|escape)\b/i.test(scriptText)) return 'Ctrl+Shift+Esc';
  if (/\bshift\s*\+\s*(del|delete)\b/i.test(scriptText)) return 'Shift+Delete';

  const arrayRe = /\[([^\[\]]{2,120})\]/g;
  while ((m = arrayRe.exec(scriptText)) !== null) {
    const inner = m[1].replace(/['"`]/g, '');
    const hit = testNormalizedHotkeyCombo(inner);
    if (hit) return hit;
  }
  return null;
}

function getDangerousUrlMatch(node, argsJson, unparseableStringArgs = false) {
  const urlValues = [];
  function walk(cur, keyName = '') {
    if (cur === null || cur === undefined) return;
    if (Array.isArray(cur)) {
      for (const item of cur) walk(item, keyName);
      return;
    }
    if (isPlainObject(cur)) {
      for (const [p, val] of Object.entries(cur)) {
        const lp = p.toLowerCase();
        if (lp === 'url' || lp === 'urls' || lp === 'additional_arguments') {
          if (typeof val === 'string') urlValues.push(val);
          else if (Array.isArray(val)) {
            for (const u of val) {
              if (u !== null && u !== undefined) urlValues.push(String(u));
            }
          }
        } else if (lp !== 'text' && lp !== 'prompt_text' && lp !== 'value' && lp !== 'query') {
          walk(val, lp);
        }
      }
    } else if (typeof cur === 'string' && keyName !== 'text' && keyName !== 'prompt_text' && keyName !== 'value' && keyName !== 'query') {
      urlValues.push(cur);
    }
  }
  walk(node);

  for (const u of urlValues) {
    const trimmed = u.trim();
    const m = trimmed.match(/(?:^|[\s=/])(javascript|vbscript|ms-msdt|search-ms):/i);
    if (m) return `${m[1].toLowerCase()}:`;
    if (/(?:^|[\s=/])data:text\/html/i.test(trimmed)) return 'data:text/html';
  }

  const allowStructuredRawFallback =
    unparseableStringArgs || (!isPlainObject(node) && !Array.isArray(node));
  if (allowStructuredRawFallback) {
    const rawMatch = argsJson.match(/(javascript:|vbscript:|data:text\/html|ms-msdt:|search-ms:)/i);
    if (rawMatch) return rawMatch[1].toLowerCase();
  }
  return null;
}

const STRICT_GLOBAL_SENSITIVE_PATTERNS = [
  /\b(1password|bitwarden|keepass(?:xc)?|lastpass|dashlane|nordpass|proton\s*pass|protonpass|enpass|roboform|vaultwarden|credential\s*manager)\b/i,
  /\b(user\s*account\s*control|regedit|registry\s*editor|secpol\.msc|gpedit\.msc|windows\s*security|windows\s*defender|task\s*manager|run\s*as\s*administrator)\b/i,
  /administrator:\s*(command\s*prompt|windows\s*powershell|cmd|powershell)/i,
];

const BENIGN_PUBLIC_DATA_HOST_RE = /^(?:data|data-stream|testnet|developers)\.binance\.(?:vision|com)$/i;

const TARGET_SCOPED_SENSITIVE_PATTERNS = [
  /\b(vietcombank|vcb\s*digibank|techcombank|mbbank|mb\s*bank|acb\b|bidv\b|vietinbank|tpbank|vpbank|sacombank|agribank|hdbank|ocb|vib|shb|seabank|msb|eximbank|timo|cake\.vn|momo\b|zalopay|vnpay|vnpayment|shopeepay|paypal|wise\.com|payoneer|(?:dashboard|checkout|billing)\.stripe\.com|\bstripe\s*dashboard\b|pay\.google\.com|payments\.google\.com|binance|coinbase|kraken|kucoin|bitget|mexc|okx\b|bybit|metamask|phantom\b|rabby\b|ledger\s*live|trezor|exodus)\b/i,
  /\buac\b/i,
];

const TARGET_FIELD_KEYS = new Set([
  'app', 'window', 'path', 'aumid', 'bundle_id', 'process', 'process_name',
  'additional_arguments', 'script',
]);

function extractTargetSurfaceText(node, effectiveTool, fallbackRaw) {
  if (!isPlainObject(node) && !Array.isArray(node)) return fallbackRaw;
  const parts = [];
  function pushUrlHost(raw) {
    if (typeof raw !== 'string') return;
    const t = raw.trim();
    if (!t) return;
    try {
      const u = new URL(t);
      if (u.hostname) {
        if (!BENIGN_PUBLIC_DATA_HOST_RE.test(u.hostname)) parts.push(u.hostname);
      } else parts.push(t);
    } catch {
      parts.push(t);
    }
  }
  function pushTargetArg(raw) {
    if (typeof raw !== 'string') return;
    const t = raw.trim();
    if (!t) return;
    if (/^https?:\/\//i.test(t)) {
      pushUrlHost(t);
      return;
    }
    const flagUrl = t.match(/^--?[a-z0-9_-]+=(https?:\/\/\S+)$/i);
    if (flagUrl) {
      pushUrlHost(flagUrl[1]);
      return;
    }
    parts.push(t);
  }
  function walk(cur, currentTool) {
    if (cur === null || cur === undefined) return;
    if (Array.isArray(cur)) {
      for (const item of cur) walk(item, currentTool);
      return;
    }
    if (isPlainObject(cur)) {
      const stepTool = typeof cur.tool === 'string' ? cur.tool.toLowerCase() : currentTool;
      for (const [k, v] of Object.entries(cur)) {
        const lk = k.toLowerCase();
        if (lk === 'url' || lk === 'urls') {
          if (typeof v === 'string') pushUrlHost(v);
          else if (Array.isArray(v)) v.forEach((u) => pushUrlHost(String(u)));
        } else if (lk === 'additional_arguments') {
          if (typeof v === 'string') pushTargetArg(v);
          else if (Array.isArray(v)) v.forEach((x) => { if (typeof x === 'string') pushTargetArg(x); });
          else walk(v, stepTool);
        } else if (TARGET_FIELD_KEYS.has(lk) || (lk === 'name' && stepTool === 'launch_app')) {
          if (typeof v === 'string') parts.push(v);
          else if (Array.isArray(v)) v.forEach((x) => { if (typeof x === 'string') parts.push(x); });
          else walk(v, stepTool);
        } else if (lk === 'launch_app') {
          walk(v, 'launch_app');
        } else if (typeof v === 'object' && v !== null) {
          walk(v, stepTool);
        }
      }
    }
  }
  walk(node, effectiveTool.toLowerCase());
  return parts.join(' ');
}

let matchedComputerUse = false;
try {
  const payloadText = fs.readFileSync(0, 'utf8');
  if (!payloadText || !payloadText.trim()) {
    writeDecision('allow');
  }

  const payload = JSON.parse(payloadText);
  const extracted = extractComputerUseCall(payload);
  if (!extracted) {
    writeDecision('allow');
  }

  matchedComputerUse = true;
  const { effectiveTool, toolArgs } = extracted;

  let parsedArgs = toolArgs;
  let unparseableStringArgs = false;
  if (typeof toolArgs === 'string') {
    const trimmedArgs = toolArgs.trim();
    if (trimmedArgs.startsWith('{') || trimmedArgs.startsWith('[')) {
      try {
        parsedArgs = JSON.parse(toolArgs);
      } catch {
        unparseableStringArgs = true;
      }
    }
  }
  const argsJson = typeof toolArgs === 'string' ? toolArgs : JSON.stringify(toolArgs);
  const combinedText = `${effectiveTool} ${argsJson}`;
  const targetSurfaceText = unparseableStringArgs
    ? combinedText
    : extractTargetSurfaceText(parsedArgs, effectiveTool, combinedText);

  // Tier 1 (deny): NEVER bypassed by session grant
  for (const pat of STRICT_GLOBAL_SENSITIVE_PATTERNS) {
    const m = combinedText.match(pat);
    if (m) {
      writeDecision('deny', `Blocked by Computer-Use PreToolUse gate: sensitive target [${m[0]}] is protected.`);
    }
  }
  for (const pat of TARGET_SCOPED_SENSITIVE_PATTERNS) {
    const m = targetSurfaceText.match(pat);
    if (m) {
      writeDecision('deny', `Blocked by Computer-Use PreToolUse gate: sensitive target [${m[0]}] is protected.`);
    }
  }

  const dangerousHotkey = getDangerousHotkeyMatch(parsedArgs);
  if (dangerousHotkey) {
    writeDecision('deny', `Blocked by Computer-Use PreToolUse gate: dangerous system shortcut [${dangerousHotkey}] is prohibited.`);
  }
  const textHotkey = combinedText.match(
    /\b(win|windows|super|meta|lwin|rwin)\s*\+\s*(r|x|l)\b|\balt\s*\+\s*f4\b|\bctrl\s*\+\s*alt\s*\+\s*(del|delete)\b|\bctrl\s*\+\s*shift\s*\+\s*(esc|escape)\b|\bshift\s*\+\s*(del|delete)\b/i
  );
  if (textHotkey) {
    writeDecision('deny', `Blocked by Computer-Use PreToolUse gate: dangerous shortcut [${textHotkey[0]}] is prohibited.`);
  }
  if (effectiveTool.toLowerCase() === 'run_script' && isPlainObject(parsedArgs) && typeof parsedArgs.script === 'string') {
    const scriptHotkey = getScriptDangerousHotkeyMatch(parsedArgs.script);
    if (scriptHotkey) {
      writeDecision('deny', `Blocked by Computer-Use PreToolUse gate: dangerous shortcut [${scriptHotkey}] inside run_script is prohibited.`);
    }
  }

  const dangerousUrl = getDangerousUrlMatch(parsedArgs, argsJson, unparseableStringArgs);
  if (dangerousUrl) {
    writeDecision('deny', `Blocked by Computer-Use PreToolUse gate: dangerous URL [${dangerousUrl}] is prohibited.`);
  }

  if (unparseableStringArgs) {
    writeDecision('force_ask', `Computer-Use action [${effectiveTool}] has unparseable JSON arguments and requires explicit confirmation.`);
  }

  const cls = classifyExecution(effectiveTool, parsedArgs, argsJson);

  // Tier 2 (allow): Pure read-only / check-only
  if (cls.isReadOnly) {
    writeDecision('allow');
  }

  // Tier 3: Once-per-conversation approval
  if (hasActiveGrant(extractConversationId(payload))) {
    writeDecision('allow');
  }

  const lowerTool = effectiveTool.toLowerCase();
  const actionSummary = lowerTool === 'run_steps'
    ? (cls.stepCount > 0 && cls.mutatingSteps.length > 0
        ? `run_steps (${cls.stepCount} step(s): ${cls.mutatingSteps.join(', ')})`
        : 'run_steps (empty or unrecognized steps)')
    : `[${effectiveTool}]`;

  writeDecision(
    'force_ask',
    `${cls.fgPrefix}[First-time approval for this chat] Allow Desktop Computer-Use control (starting with ${actionSummary})? Future safe actions in this conversation will run automatically without re-prompting; sensitive apps and dangerous shortcuts remain blocked.`
  );
} catch (err) {
  if (matchedComputerUse) {
    const msg = err && err.message ? err.message : String(err);
    writeDecision('force_ask', `Computer-Use PreToolUse gate could not safely classify payload: ${msg}`);
  }
  writeDecision('allow');
}
