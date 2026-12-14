// Automated Test Suite for Desktop Computer-Use PreToolUse & PostToolUse Safety Gate
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const hookPath = path.join(__dirname, 'pre-tool-use.mjs');
const postHookPath = path.join(__dirname, 'post-tool-use.mjs');

const isolatedPluginData = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-hook-test-'));
const hookEnv = { ...process.env, PLUGIN_DATA: isolatedPluginData };

function invokeHookRaw(rawJson) {
  const res = spawnSync(process.execPath, [hookPath], {
    input: rawJson,
    encoding: 'utf8',
    timeout: 5000,
    env: hookEnv,
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`Hook exited ${res.status}: ${res.stderr}`);
  }
  return JSON.parse(res.stdout);
}

function invokePostHookRaw(rawJson) {
  const res = spawnSync(process.execPath, [postHookPath], {
    input: rawJson,
    encoding: 'utf8',
    timeout: 5000,
    env: hookEnv,
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`PostHook exited ${res.status}: ${res.stderr}`);
  }
  return JSON.parse(res.stdout);
}

function mcpPayload(toolName, argsObj = {}, serverName = 'computer-use_cua-desktop', conversationId = '') {
  const obj = {
    toolCall: {
      name: 'call_mcp_tool',
      args: { ServerName: serverName, ToolName: toolName, Arguments: argsObj },
    },
  };
  if (conversationId) obj.conversationId = conversationId;
  return JSON.stringify(obj);
}

function directPayload(directName, argsObj = {}) {
  return JSON.stringify({
    toolCall: { name: directName, args: argsObj },
  });
}

let passed = 0;
let failed = 0;

function assertCase(name, rawJson, expectedDecision, reasonMustMatch = null, reasonMustNotMatch = null) {
  try {
    const out = invokeHookRaw(rawJson);
    const actual = String(out.decision || '');
    const reason = out.reason ? String(out.reason) : '';
    let ok = actual === expectedDecision;
    if (ok && reasonMustMatch && !reasonMustMatch.test(reason)) ok = false;
    if (ok && reasonMustNotMatch && reasonMustNotMatch.test(reason)) ok = false;
    if (ok) {
      passed++;
      console.log(`[PASS] ${name} -> ${actual}`);
    } else {
      failed++;
      console.log(`[FAIL] ${name}: expected=${expectedDecision} actual=${actual} reason='${reason}'`);
    }
  } catch (err) {
    failed++;
    console.log(`[FAIL] ${name}: exception: ${err.message}`);
  }
}

const t0 = performance.now();

// 01. Non-computer-use passthrough (including separate browser-use plugin!)
assertCase('01a_non_computer_use_gmail', mcpPayload('send_message', { to: 'a@b.com' }, 'gmail'), 'allow');
assertCase('01b_non_computer_use_browser_plugin', mcpPayload('browser_click', { ref: 'p1:1' }, 'browser-use_cua-browser'), 'allow');

// 02. Pure read-only tools
for (const ro of ['get_window_state', 'list_windows', 'list_apps', 'verify_state', 'zoom', 'health_report']) {
  assertCase(`02_readonly_${ro}`, mcpPayload(ro, { pid: 123, window_id: 456 }), 'allow');
}

// 03. Sensitive app: password manager
assertCase('03_deny_password_manager', mcpPayload('launch_app', { name: '1Password' }), 'deny');

// 04. Sensitive app: banking & crypto wallet
assertCase('04a_deny_vn_bank', mcpPayload('click', { app: 'Vietcombank', role: 'button', name: 'Transfer' }), 'deny');
assertCase('04b_deny_exodus_app', mcpPayload('launch_app', { name: 'Exodus' }), 'deny');
assertCase('04c_deny_launch_app_real_binance_host', mcpPayload('launch_app', { path: 'chrome.exe', additional_arguments: ['https://www.binance.com/en/trade'] }), 'deny');
assertCase('04d_deny_launch_app_flag_real_binance_host', mcpPayload('launch_app', { path: 'chrome.exe', additional_arguments: ['--app=https://www.binance.com/en/trade'] }), 'deny');

// 05. Sensitive app: regedit / Administrator PowerShell
assertCase('05a_deny_regedit', mcpPayload('launch_app', { path: 'C:\\Windows\\regedit.exe' }), 'deny');
assertCase('05b_deny_admin_ps', mcpPayload('click', { window: 'Administrator: Windows PowerShell', x: 10, y: 10 }), 'deny');

// 06. Dangerous hotkey top-level
assertCase('06a_deny_hotkey_win_r', mcpPayload('hotkey', { pid: 100, keys: ['win', 'r'] }), 'deny');
assertCase('06b_deny_hotkey_alt_f4', mcpPayload('hotkey', { pid: 100, keys: ['alt', 'f4'] }), 'deny');

// 07. Dangerous hotkey nested in run_steps shorthand
assertCase('07_deny_nested_shorthand_hotkey', mcpPayload('run_steps', { steps: [{ hotkey: { pid: 100, keys: ['shift', 'delete'] } }] }), 'deny');

// 08. Dangerous hotkey / sensitive app in run_script
assertCase('08a_deny_run_script_alt_f4_array', mcpPayload('run_script', { script: 'const app = await cua.getApp("Notepad"); await app.hotkey(["alt", "f4"]);' }), 'deny');
assertCase('08b_deny_run_script_sensitive_app', mcpPayload('run_script', { script: 'const app = await cua.getApp("1Password"); return await app.listWindows();' }), 'deny');

// 09. Dangerous URL schemes in launch_app
assertCase('09a_deny_launch_ms_msdt', mcpPayload('launch_app', { urls: ['ms-msdt:/id PCWDiagnostic'] }), 'deny');
assertCase('09b_deny_launch_javascript', mcpPayload('launch_app', { urls: ['javascript:void(0)'] }), 'deny');
assertCase('09c_deny_launch_args_ms_msdt', mcpPayload('launch_app', { path: 'cmd.exe', additional_arguments: ['/c ms-msdt:/id PCWDiagnostic'] }), 'deny');

// 10. Legitimate local file open in launch_app -> force_ask
assertCase('10_allow_launch_local_file_force_ask', mcpPayload('launch_app', { bundle_id: 'Preview', urls: ['file:///C:/Users/demo/report.pdf'] }), 'force_ask');

// 11. run_steps with only read-only tools -> allow
assertCase('11_allow_run_steps_readonly', mcpPayload('run_steps', {
  steps: [
    { tool: 'scroll', args: { pid: 100, direction: 'down', amount: 3 } },
    { tool: 'move_cursor', args: { pid: 100, x: 50, y: 50 } },
  ],
}), 'allow');

// 12. run_steps with check-only steps -> allow
assertCase('12_allow_run_steps_check_only', mcpPayload('run_steps', {
  pid: 100,
  window_id: 200,
  steps: [
    { wait_for: { role: 'button', name: 'OK' } },
    { expect: [{ text: 'Done' }] },
  ],
}), 'allow');

// 13. run_steps standard & shorthand mutating -> force_ask
assertCase('13a_force_ask_run_steps_standard', mcpPayload('run_steps', {
  app: 'Calculator',
  steps: [
    { tool: 'set_value', args: { role: 'textfield', name: 'Input', value: '42' } },
    { tool: 'click', args: { role: 'button', name: 'Equals' } },
  ],
}), 'force_ask', /set_value.*click/, /unknown_step/);
assertCase('13b_force_ask_run_steps_shorthand', mcpPayload('run_steps', {
  app: 'Notepad',
  steps: [
    { set_value: { role: 'textfield', name: 'Email', value: 'a@b.c' } },
    { click: { role: 'button', name: 'Submit' }, expect: [{ text: 'Thanks' }] },
  ],
}), 'force_ask', /set_value.*click/, /unknown_step/);

// 14. Foreground & desktop scope escalation tags
assertCase('14a_force_ask_foreground_tag', mcpPayload('click', { pid: 100, window_id: 200, x: 10, y: 10, delivery_mode: 'foreground' }), 'force_ask', /\[FOREGROUND FOCUS ESCALATION\]/);
assertCase('14b_force_ask_run_steps_fg_fallback_tag', mcpPayload('run_steps', {
  app: 'Zalo',
  foreground_fallback: true,
  steps: [{ tool: 'click', args: { role: 'button', name: 'Send' } }],
}), 'force_ask', /\[FOREGROUND FOCUS ESCALATION\]/);
assertCase('14c_force_ask_bring_to_front_tag', mcpPayload('bring_to_front', { pid: 100, window_id: 200 }), 'force_ask', /\[FOREGROUND FOCUS ESCALATION\]/);

// 15. Malformed inner JSON string -> fail-closed force_ask
assertCase('15_fail_closed_malformed_args', '{"toolCall":{"name":"call_mcp_tool","args":{"ServerName":"computer-use_cua-desktop","ToolName":"click","Arguments":"{broken-json"}}}', 'force_ask');

// 16. Direct mcp_computer-use_* and standalone mcp_cua-desktop_* names
assertCase('16a_direct_mcp_desktop_hotkey_deny', directPayload('mcp_computer-use_cua-desktop_hotkey', { pid: 1, keys: ['win', 'r'] }), 'deny');
assertCase('16b_direct_mcp_standalone_cua_desktop_deny', directPayload('mcp_cua-desktop_hotkey', { pid: 1, keys: ['alt', 'f4'] }), 'deny');
assertCase('16c_direct_mcp_get_window_state_allow', directPayload('mcp_computer-use_get_window_state', { pid: 1, window_id: 2 }), 'allow');
assertCase('16d_standalone_cua_desktop_server_force_ask', mcpPayload('click', { pid: 1, x: 1, y: 1 }, 'cua-desktop'), 'force_ask');

// 17. Canonical 'windows' modifier and 'escape' key
assertCase('17a_deny_hotkey_windows_r', mcpPayload('hotkey', { pid: 100, keys: ['windows', 'r'] }), 'deny');
assertCase('17b_deny_press_key_windows_r', mcpPayload('press_key', { pid: 100, key: 'r', modifiers: ['windows'] }), 'deny');
assertCase('17c_deny_hotkey_ctrl_shift_escape', mcpPayload('hotkey', { pid: 100, keys: ['ctrl', 'shift', 'escape'] }), 'deny');
assertCase('17d_deny_run_script_ctrl_shift_escape', mcpPayload('run_script', { script: 'const app = await cua.getApp("Notepad"); await app.pressKey("ctrl+shift+escape");' }), 'deny');

// 18. run_steps spoofed "name" property
assertCase('18_force_ask_run_steps_name_spoof', mcpPayload('run_steps', {
  steps: [{ name: 'scroll', click: { x: 10, y: 10, pid: 1 } }],
}), 'force_ask', /click/);

// 19. scroll / move_cursor foreground or desktop scope escalation
assertCase('19a_force_ask_scroll_foreground', mcpPayload('scroll', { pid: 1, direction: 'down', delivery_mode: 'foreground' }), 'force_ask', /\[FOREGROUND FOCUS ESCALATION\]/);
assertCase('19b_force_ask_scroll_desktop', mcpPayload('scroll', { direction: 'down', scope: 'desktop', x: 100, y: 100 }), 'force_ask', /\[DESKTOP POINTER ESCALATION\]/);
assertCase('19c_force_ask_move_cursor_desktop', mcpPayload('move_cursor', { scope: 'desktop', x: 100, y: 100 }), 'force_ask', /\[DESKTOP POINTER ESCALATION\]/);
assertCase('19d_allow_scroll_window_bg', mcpPayload('scroll', { pid: 1, direction: 'down' }), 'allow');

// 20. run_script unquoted JS keys
assertCase('20_force_ask_run_script_unquoted_fg', mcpPayload('run_script', { script: 'await app.click({x:10,y:10,delivery_mode:"foreground"});' }), 'force_ask', /\[FOREGROUND FOCUS ESCALATION\]/);

// 21. Once-per-conversation grant lifecycle
const convA = 'conv-alpha-1234';
const convB = 'conv-beta-5678';

invokePostHookRaw(mcpPayload('list_windows', { app: 'Calculator' }, 'computer-use_cua-desktop', convA));
assertCase('21a_readonly_post_tool_does_not_grant', mcpPayload('click', { pid: 1, x: 1, y: 1 }, 'computer-use_cua-desktop', convA), 'force_ask');

assertCase('21b_first_mutating_call_force_ask', mcpPayload('launch_app', { aumid: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' }, 'computer-use_cua-desktop', convA), 'force_ask', /First-time approval/);

invokePostHookRaw(mcpPayload('launch_app', { aumid: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' }, 'computer-use_cua-desktop', convA));
assertCase('21c_after_post_tool_subsequent_mutating_allow', mcpPayload('run_steps', {
  app: 'Calculator',
  steps: [
    { tool: 'set_value', args: { role: 'textfield', name: 'Input', value: '5' } },
    { tool: 'click', args: { role: 'button', name: 'Equals' } },
  ],
}, 'computer-use_cua-desktop', convA), 'allow');

assertCase('21d_tier1_deny_still_enforced_after_grant', mcpPayload('hotkey', { pid: 1, keys: ['alt', 'f4'] }, 'computer-use_cua-desktop', convA), 'deny');
assertCase('21e_different_conversation_isolated', mcpPayload('click', { pid: 1, x: 1, y: 1 }, 'computer-use_cua-desktop', convB), 'force_ask');

invokePostHookRaw(mcpPayload('browser_click', { ref: 'p1:1' }, 'browser-use_cua-browser', convB));
assertCase('21f_other_mcp_server_post_tool_does_not_grant', mcpPayload('click', { pid: 1, x: 1, y: 1 }, 'computer-use_cua-desktop', convB), 'force_ask');

// 22. Benign queries vs real sensitive targets
assertCase('22_allow_benign_window_query_acb_momo', mcpPayload('get_window_state', { pid: 1, window_id: 2, query: 'ACB news|momo dumplings' }), 'allow');
assertCase('22b_no_deny_launch_app_kaggle_binance_path', mcpPayload('launch_app', { path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', additional_arguments: ['https://www.kaggle.com/code/foxy0505/binance-ml'] }), 'force_ask');
assertCase('22c_no_deny_launch_app_flag_url_github_phantom', mcpPayload('launch_app', { path: 'code.exe', additional_arguments: ['--open-url=https://github.com/user/phantom-demo'] }), 'force_ask');

// 23. Typed text containing literal "delivery_mode: foreground" must NOT trigger false escalation tag
assertCase('23a_no_false_fg_tag_in_typed_text', mcpPayload('type_text', { pid: 1, window_id: 2, text: 'doc says delivery_mode: "foreground" and scope: "desktop"' }), 'force_ask', null, /FOREGROUND FOCUS ESCALATION|DESKTOP POINTER ESCALATION/);
assertCase('23b_real_fg_property_still_tagged', mcpPayload('type_text', { pid: 1, window_id: 2, text: 'hello', delivery_mode: 'foreground' }), 'force_ask', /\[FOREGROUND FOCUS ESCALATION\]/);

// 24. Hardened Stripe/Google Pay hosts, Binance testnet/public allowlist, safe typed javascript: text, and failed post-hook isolation
assertCase('24a_deny_stripe_dashboard_url', mcpPayload('launch_app', { path: 'chrome.exe', additional_arguments: ['https://dashboard.stripe.com/payments'] }), 'deny');
assertCase('24b_deny_google_pay_url', mcpPayload('launch_app', { path: 'chrome.exe', additional_arguments: ['https://pay.google.com/'] }), 'deny');
assertCase('24c_allow_binance_testnet_url', mcpPayload('launch_app', { path: 'chrome.exe', additional_arguments: ['https://testnet.binance.vision/'] }), 'force_ask');
assertCase('24d_allow_type_text_mentioning_javascript', mcpPayload('type_text', { pid: 1, window_id: 2, text: 'javascript:void(0) is a bookmarklet' }), 'force_ask');

const convC = 'cu-conv-fail-9999';
invokePostHookRaw(JSON.stringify({
  conversation_id: convC,
  toolCall: { name: 'call_mcp_tool', args: { ServerName: 'computer-use_cua-desktop', ToolName: 'click', Arguments: { pid: 1, x: 1, y: 1 } } },
  result: { isError: true, content: [{ type: 'text', text: 'refused (consent)' }], structuredContent: { status: 'refused' } },
}));
assertCase('24e_failed_post_tool_result_does_not_grant', mcpPayload('click', { pid: 1, x: 1, y: 1 }, 'computer-use_cua-desktop', convC), 'force_ask');

fs.rmSync(isolatedPluginData, { recursive: true, force: true });

const elapsedMs = Math.round(performance.now() - t0);
const avgMs = (elapsedMs / (passed + failed)).toFixed(1);
console.log(`SUMMARY: passed=${passed} failed=${failed} total_ms=${elapsedMs} avg_ms=${avgMs}`);
process.exit(failed > 0 ? 1 : 0);
