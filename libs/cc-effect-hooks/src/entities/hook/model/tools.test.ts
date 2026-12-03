import type { BUILTIN_TOOL_NAMES } from "@anthropic-ai/claude-agent-sdk";
import { describe, expectTypeOf, it } from "@effect/vitest";

import type { ToolInput, ToolInputs } from "./tools.ts";

describe("ToolInputs", () => {
  it("names only tools that the Agent SDK lists as built in", () => {
    expectTypeOf<keyof ToolInputs>().toExtend<(typeof BUILTIN_TOOL_NAMES)[number]>();
  });

  it("gives an MCP tool a plain object", () => {
    expectTypeOf<ToolInput<"mcp__github__push_files">>().toEqualTypeOf<
      Readonly<Record<string, unknown>>
    >();
    expectTypeOf<ToolInput<"Bash">["command"]>().toEqualTypeOf<string>();
  });
});
