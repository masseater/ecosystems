import { Array as Arr, Option, Predicate, Record, pipe } from "effect";

/**
 * Start of a Claude Code MCP tool name, such as mcp__server__tool.
 * @hime5 agent-effect-plugins.tools.claude-mcp-prefix
 */
const MCP_PREFIX = "mcp__";

/**
 * Text between the server and the tool in a Claude Code MCP tool name.
 * @hime5 agent-effect-plugins.tools.claude-mcp-separator
 */
const MCP_SEPARATOR = "__";

/**
 * Start of the name Antigravity gives an MCP tool it exposes directly, such as mcp_server_tool.
 * @hime5 agent-effect-plugins.tools.eager-mcp-prefix
 */
const EAGER_MCP_PREFIX = "mcp_";

/**
 * Antigravity tool through which the model calls an MCP tool named in its arguments.
 * @hime5 agent-effect-plugins.tools.lazy-mcp-tool
 */
const LAZY_MCP = "call_mcp_tool";

/**
 * Matcher that selects every MCP tool Antigravity exposes directly.
 * @hime5 agent-effect-plugins.tools.any-eager-mcp-matcher
 */
const ANY_EAGER_MCP = "mcp_.*";

/**
 * Antigravity tools that stand for each Claude Code built-in tool, so a hook matcher written for
 * Claude Code can be translated.
 * @hime5 agent-effect-plugins.tools.antigravity-names
 */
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

/**
 * Claude Code tool each Antigravity built-in tool corresponds to, so a payload can be presented to
 * a Claude Code style hook.
 * @hime5 agent-effect-plugins.tools.claude-names
 */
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

/**
 * Claude Code tools that have an Antigravity counterpart.
 * @hime5 agent-effect-plugins.tools.known-claude-tools
 */
export const KNOWN_CLAUDE_TOOLS: readonly string[] = Record.keys(NAMES);

/**
 * Pattern that splits a Claude Code MCP tool name into server and tool.
 * @hime5 agent-effect-plugins.tools.claude-mcp-name-pattern
 */
const MCP_NAME = /^mcp__(?<server>.+?)__(?<tool>.+)$/u;

/**
 * Pattern that splits an Antigravity direct MCP tool name into server and tool.
 * @hime5 agent-effect-plugins.tools.eager-mcp-name-pattern
 */
const EAGER_MCP_NAME = /^mcp_(?<server>[^_]+)_(?<tool>.+)$/u;

/** Extracts the server and tool from an MCP tool name with the given pattern. */
const partsOf = (pattern: RegExp, tool: string): Option.Option<readonly [string, string]> =>
  pipe(
    Option.fromNullishOr(pattern.exec(tool)),
    Option.flatMapNullishOr((found) => found.groups),
    Option.map(({ server = "", tool: name = "" }): readonly [string, string] => [server, name]),
  );

/**
 * Translates a Claude Code tool name into the Antigravity tools a matcher must name, or none when
 * it has no counterpart.
 */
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

/**
 * Antigravity matchers that together catch every MCP tool call, lazy or direct.
 * @hime5 agent-effect-plugins.tools.any-mcp-tool
 */
export const ANY_MCP_TOOL: readonly string[] = [LAZY_MCP, ANY_EAGER_MCP];

/** Reads a text argument of a tool call, or empty text when it is missing or not text. */
const stringArg = (args: Readonly<Record<string, unknown>>, key: string): string =>
  pipe(
    Record.get(args, key),
    Option.filter((value): value is string => typeof value === "string"),
    Option.getOrElse(() => ""),
  );

/** Rewrites an Antigravity direct MCP tool name into the Claude Code form. */
const eagerMcpName = (tool: string): Option.Option<string> =>
  Option.map(
    partsOf(EAGER_MCP_NAME, tool),
    ([server, name]) => `${MCP_PREFIX}${server}${MCP_SEPARATOR}${name}`,
  );

/**
 * Gives the Claude Code tool name for an Antigravity tool call, resolving lazy MCP calls through
 * their arguments.
 */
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

/** Drops entries whose value is undefined. */
const defined = (entries: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> =>
  pipe(entries, Record.filter(Predicate.isNotUndefined));

/**
 * Reads an object argument of a tool call, or an empty object when it is missing or not an object.
 */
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

/**
 * Rewrites the arguments of an Antigravity tool call into the input Claude Code gives the same
 * tool.
 */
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
