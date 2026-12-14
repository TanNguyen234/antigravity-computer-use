// PostToolUse Grant Recorder for Computer-Use (records once-per-conversation approval after mutating success)
import fs from 'node:fs';
import {
  classifyExecution,
  extractComputerUseCall,
  extractConversationId,
  isFailedToolResult,
  recordGrant,
} from './grant-store.mjs';

try {
  const payloadText = fs.readFileSync(0, 'utf8');
  if (!payloadText || !payloadText.trim()) {
    process.stdout.write('{}');
    process.exit(0);
  }

  const payload = JSON.parse(payloadText);
  if (isFailedToolResult(payload)) {
    process.stdout.write('{}');
    process.exit(0);
  }

  const extracted = extractComputerUseCall(payload);
  if (!extracted) {
    process.stdout.write('{}');
    process.exit(0);
  }

  const { effectiveTool, toolArgs } = extracted;
  let parsedArgs = toolArgs;
  if (typeof toolArgs === 'string') {
    const trimmed = toolArgs.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        parsedArgs = JSON.parse(toolArgs);
      } catch {
        process.stdout.write('{}');
        process.exit(0);
      }
    }
  }
  const argsJson = typeof toolArgs === 'string' ? toolArgs : JSON.stringify(toolArgs);
  const cls = classifyExecution(effectiveTool, parsedArgs, argsJson);

  if (!cls.isReadOnly) {
    recordGrant(extractConversationId(payload));
  }
} catch {
  // Never break tool completion
}
process.stdout.write('{}');
process.exit(0);
