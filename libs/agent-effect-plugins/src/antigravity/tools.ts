import { Array as Arr, Option, Predicate, Record, pipe } from "effect";

/** @hime5 agent-effect-plugins.tools.claude-mcp-prefix Start of a Claude Code MCP tool name, such as mcp__server__tool. */
const MCP_PREFIX = "mcp__";

/** @hime5 agent-effect-plugins.tools.claude-mcp-separator Text between the server and the tool in a Claude Code MCP tool name. */
const MCP_SEPARATOR = "__";

/** @hime5 agent-effect-plugins.tools.eager-mcp-prefix Start of the name Antigravity gives an MCP tool it exposes directly, such as mcp_server_tool. */
const EAGER_MCP_PREFIX = "mcp_";

/** @hime5 agent-effect-plugins.tools.lazy-mcp-tool Antigravity tool through which the model calls an MCP tool named in its arguments. */
const LAZY_MCP = "call_mcp_tool";

/** @hime5 agent-effect-plugins.tools.any-eager-mcp-matcher Matcher that selects every MCP tool Antigravity exposes directly. */
const ANY_EAGER_MCP = "mcp_.*";

/** @hime5 agent-effect-plugins.tools.antigravity-names Antigravity tools that stand for each Claude Code built-in tool, so a hook matcher written for Claude Code can be translated. */
const NAMES: Readonly<Record<string, readonly string[]>> = {
  Bash: ["run_command"],
  Read: ["read_file"],
  Glob: ["read_file"],
  Grep: ["read_file"],
  Write: ["write_file"],
  Edit: ["edit_file"],
  MultiEdit: ["edit_file"],
  NotebookEdit: ["edit_file"],
  WebSearch: ["search_web"],
  WebFetch: ["search_web"],
  AskUserQuestion: ["ask_question"],
  Skill: ["lookup_skill", "lookup_skills"],
};

/** @hime5 agent-effect-plugins.tools.claude-names Claude Code tool each Antigravity built-in tool corresponds to, so a payload can be presented to a Claude Code style hook. */
const CLAUDE_NAMES: Readonly<Record<string, string>> = {
  run_command: "Bash",
  read_file: "Read",
  write_file: "Write",
  edit_file: "Edit",
  search_web: "WebSearch",
  ask_question: "AskUserQuestion",
  lookup_skill: "Skill",
  lookup_skills: "Skill",
};

/** @hime5 agent-effect-plugins.tools.known-claude-tools Claude Code tools that have an Antigravity counterpart. */
export const KNOWN_CLAUDE_TOOLS: readonly string[] = Record.keys(NAMES);

/** @hime5 agent-effect-plugins.tools.claude-mcp-name-pattern Pattern that splits a Claude Code MCP tool name into server and tool. */
const MCP_NAME = /^mcp__(?<server>.+?)__(?<tool>.+)$/u;

/** @hime5 agent-effect-plugins.tools.eager-mcp-name-pattern Pattern that splits an Antigravity direct MCP tool name into server and tool. */
const EAGER_MCP_NAME = /^mcp_(?<server>[^_]+)_(?<tool>.+)$/u;

const partsOf = (pattern: RegExp, tool: string): Option.Option<readonly [string, string]> =>
  pipe(
    Option.fromNullishOr(pattern.exec(tool)),
    Option.flatMapNullishOr((found) => found.groups),
    Option.map(({ server = "", tool: name = "" }): readonly [string, string] => [server, name]),
  );

export const antigravityToolsOf = (tool: string): readonly string[] =>
  pipe(
    Record.get(NAMES, tool),
    Option.orElse(() =>
      pipe(
        partsOf(MCP_NAME, tool),
        Option.map(([server, name]) => [LAZY_MCP, `${EAGER_MCP_PREFIX}${server}_${name}`]),
      ),
    ),
    Option.getOrElse((): readonly string[] => []),
  );

/** @hime5 agent-effect-plugins.tools.any-mcp-tool Antigravity matchers that together catch every MCP tool call, lazy or direct. */
export const ANY_MCP_TOOL: readonly string[] = [LAZY_MCP, ANY_EAGER_MCP];

const stringArg = (args: Readonly<Record<string, unknown>>, key: string): string =>
  pipe(
    Record.get(args, key),
    Option.filter((value): value is string => typeof value === "string"),
    Option.getOrElse(() => ""),
  );

const eagerMcpName = (tool: string): Option.Option<string> =>
  Option.map(
    partsOf(EAGER_MCP_NAME, tool),
    ([server, name]) => `${MCP_PREFIX}${server}${MCP_SEPARATOR}${name}`,
  );

export const claudeToolOf = (tool: string, args: Readonly<Record<string, unknown>>): string => {
  if (tool === LAZY_MCP) {
    return `${MCP_PREFIX}${stringArg(args, "ServerName")}${MCP_SEPARATOR}${stringArg(args, "ToolName")}`;
  }
  return pipe(
    Record.get(CLAUDE_NAMES, tool),
    Option.orElse(() => eagerMcpName(tool)),
    Option.getOrElse(() => tool),
  );
};

const defined = (entries: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> =>
  pipe(entries, Record.filter(Predicate.isNotUndefined));

const objectArg = (
  args: Readonly<Record<string, unknown>>,
  key: string,
): Readonly<Record<string, unknown>> =>
  pipe(
    Record.get(args, key),
    Option.filter(
      (value): value is Readonly<Record<string, unknown>> =>
        typeof value === "object" && value !== null && !Arr.isArray(value),
    ),
    Option.getOrElse(() => ({})),
  );

export const claudeToolInputOf = (
  tool: string,
  args: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> => {
  switch (tool) {
    case "run_command": {
      return { command: stringArg(args, "CommandLine") };
    }
    case "read_file": {
      return defined({ file_path: stringArg(args, "Path"), offset: args["StartLine"] });
    }
    case "write_file": {
      return { file_path: stringArg(args, "Path"), content: stringArg(args, "Content") };
    }
    case "edit_file": {
      return {
        file_path: stringArg(args, "Path"),
        old_string: stringArg(args, "Target"),
        new_string: stringArg(args, "Replacement"),
      };
    }
    case LAZY_MCP: {
      return objectArg(args, "Arguments");
    }
    default: {
      return args;
    }
  }
};
