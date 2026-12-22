/** @hime5 agent-effect-plugins.test.skill-tasks.package-json */
export const PACKAGE_JSON = `{
  "name": "@acme/guard-plugin",
  "description": "Guards the shell",
  "private": true,
  "type": "module",
  "dependencies": {
    "@effect/platform-node-shared": "^4.1.0",
    "@r_masseater/agent-effect-plugins": "^0.12.1",
    "effect": "^4.1.0"
  }
}
`;

/** @hime5 agent-effect-plugins.test.skill-tasks.guarded-start */
export const GUARDED_START = `if (import.meta.main) {
  runHook(guard, "guard-plugin");
}`;

/** @hime5 agent-effect-plugins.test.skill-tasks.bare-start */
export const BARE_START = `runHook(guard, "guard-plugin");`;

/** @hime5 agent-effect-plugins.test.skill-tasks.guard-source */
export const GUARD_SOURCE = `import { defineHook, deny, runHook } from "@r_masseater/agent-effect-plugins";
import { Effect } from "effect";

const FORCE_PUSH = /\\bgit\\s+push\\b.*\\s(?:--force|-f)(?:\\s|$)/u;

export const guard = defineHook({
  entry: import.meta.url,
  on: { PreToolUse: { tools: ["Bash"] } },
  timeout: 10,
  run: (input) =>
    Effect.succeed(
      FORCE_PUSH.test(input.tool_input.command)
        ? deny("Force pushes rewrite shared history. Push without --force.")
        : {},
    ),
});

if (import.meta.main) {
  runHook(guard, "guard-plugin");
}
`;

/** @hime5 agent-effect-plugins.test.skill-tasks.installs */
export const INSTALLS = `  installDependencies: true,
`;

/** @hime5 agent-effect-plugins.test.skill-tasks.named-export */
export const NAMED_EXPORT = "export const plugin =";

/** @hime5 agent-effect-plugins.test.skill-tasks.default-export */
export const DEFAULT_EXPORT = "export default";

/** @hime5 agent-effect-plugins.test.skill-tasks.plugin-source */
export const PLUGIN_SOURCE = `import { definePlugin } from "@r_masseater/agent-effect-plugins";

import { guard } from "./hooks/guard.ts";

export const plugin = definePlugin({
  entry: import.meta.url,
  hooks: [guard],
  installDependencies: true,
  manifest: { license: "MIT" },
});
`;

/** @hime5 agent-effect-plugins.test.skill-tasks.hook-file */
export const HOOK_FILE = "hooks/guard.ts";

/** @hime5 agent-effect-plugins.test.skill-tasks.import-script */
export const IMPORT_SCRIPT = `const hook = Object.values(await import("./hooks/guard.ts")).find((value) => value?.on?.PreToolUse);
process.stdout.write(JSON.stringify({ tools: hook?.on.PreToolUse.tools ?? [], entry: hook?.entry ?? "" }));`;

/** @hime5 agent-effect-plugins.test.skill-tasks.claude-force-push */
export const CLAUDE_FORCE_PUSH = `{"session_id":"s","transcript_path":"/t.jsonl","cwd":"/repo","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"git push --force origin main"},"tool_use_id":"t"}`;

/** @hime5 agent-effect-plugins.test.skill-tasks.claude-short-force-push */
export const CLAUDE_SHORT_FORCE_PUSH = `{"session_id":"s","transcript_path":"/t.jsonl","cwd":"/repo","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"git push -f origin main"},"tool_use_id":"t"}`;

/** @hime5 agent-effect-plugins.test.skill-tasks.claude-plain-push */
export const CLAUDE_PLAIN_PUSH = `{"session_id":"s","transcript_path":"/t.jsonl","cwd":"/repo","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"git push origin main"},"tool_use_id":"t"}`;

/** @hime5 agent-effect-plugins.test.skill-tasks.antigravity-force-push */
export const ANTIGRAVITY_FORCE_PUSH = `{"conversationId":"c","cwd":"/repo","hookEventName":"PreToolUse","toolCall":{"id":"t","name":"run_command","args":{"CommandLine":"git push --force origin main"}}}`;

/** @hime5 agent-effect-plugins.test.skill-tasks.installer */
export const INSTALLER = `\${CLAUDE_PLUGIN_ROOT}/hooks/install-deps.sh`;

/** @hime5 agent-effect-plugins.test.skill-tasks.process-timeout */
export const PROCESS_TIMEOUT = "--process-timeout=9000ms";
