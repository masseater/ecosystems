import { describe, expect, it } from "vite-plus/test";

import { launchedScripts } from "./launched.ts";

/** @hime5 agent-effect-plugins.test.launched.install-deps */
const INSTALL_DEPS = `\${CLAUDE_PLUGIN_ROOT}/hooks/install-deps.sh`;

const hook = (args: readonly string[]): unknown => ({ type: "command", command: "sh", args });

describe("launchedScripts", () => {
  it("lists the modules and the scripts that install-deps.sh starts for hooks and MCP servers", () => {
    const hooks = {
      modules: ["./register.ts"],
      hooks: {
        SessionStart: [
          { hooks: [hook([INSTALL_DEPS, "session-start.ts", "--process-timeout=9000ms"])] },
        ],
        PreToolUse: [
          {
            matcher: "^Bash$",
            hooks: [hook([INSTALL_DEPS, "guard.ts"]), hook([INSTALL_DEPS, "session-start.ts"])],
          },
        ],
      },
    };
    const manifest = {
      name: "plugin",
      mcpServers: { search: { command: "sh", args: [INSTALL_DEPS, "../search/server.ts"] } },
    };

    expect(launchedScripts(hooks, manifest)).toStrictEqual([
      "hooks/guard.ts",
      "hooks/register.ts",
      "hooks/session-start.ts",
      "search/server.ts",
    ]);
  });

  it("lists nothing for a command that install-deps.sh does not start or a file it cannot read", () => {
    const hooks = { hooks: { Stop: [{ hooks: [hook(["node", "hooks/stop.ts"])] }] } };

    expect([
      launchedScripts(hooks, { name: "plugin" }),
      launchedScripts("not json", "not json"),
    ]).toStrictEqual([[], []]);
  });
});
