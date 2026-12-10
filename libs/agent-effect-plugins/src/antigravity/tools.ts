import { Array as Arr, Option, Predicate, Record, String as Str, pipe } from "effect";

/** @hime5 agent-effect-plugins.tools.claude-mcp-prefix */
const MCP_PREFIX = "mcp__";

/** @hime5 agent-effect-plugins.tools.claude-mcp-separator */
const MCP_SEPARATOR = "__";

/** @hime5 agent-effect-plugins.tools.eager-mcp-prefix */
const EAGER_MCP_PREFIX = "mcp_";

/** @hime5 agent-effect-plugins.tools.lazy-mcp-tool */
const LAZY_MCP = "call_mcp_tool";

/** @hime5 agent-effect-plugins.tools.any-eager-mcp-matcher */
const ANY_EAGER_MCP = "mcp_.*";

/** @hime5 agent-effect-plugins.tools.antigravity-names */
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

/** @hime5 agent-effect-plugins.tools.claude-names */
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

/** @hime5 agent-effect-plugins.tools.known-claude-tools */
export const KNOWN_CLAUDE_TOOLS: readonly string[] = Record.keys(NAMES);

/** @hime5 agent-effect-plugins.tools.start */
const START = 0;

/** @hime5 agent-effect-plugins.tools.eager-mcp-separator */
const EAGER_MCP_SEPARATOR = "_";

const splitPrefixed = (
  prefix: string,
  separator: string,
  tool: string,
): Option.Option<readonly [string, string]> => {
  if (!Str.startsWith(prefix)(tool)) {
    return Option.none();
  }
  const rest = Str.slice(prefix.length)(tool);
  return pipe(
    Str.indexOf(separator)(rest),
    Option.flatMap((at) => {
      const server = Str.slice(START, at)(rest);
      const name = Str.slice(at + separator.length)(rest);
      return Option.liftPredicate(
        [server, name] as const,
        () => Str.isNonEmpty(server) && Str.isNonEmpty(name),
      );
    }),
  );
};

export const antigravityToolsOf = (tool: string): readonly string[] =>
  pipe(
    Record.get(NAMES, tool),
    Option.orElse(() =>
      pipe(
        splitPrefixed(MCP_PREFIX, MCP_SEPARATOR, tool),
        Option.map(([server, name]) => [LAZY_MCP, `${EAGER_MCP_PREFIX}${server}_${name}`]),
      ),
    ),
    Option.getOrElse((): readonly string[] => []),
  );

/** @hime5 agent-effect-plugins.tools.any-mcp-tool */
export const ANY_MCP_TOOL: readonly string[] = [LAZY_MCP, ANY_EAGER_MCP];

const stringArg = (args: Readonly<Record<string, unknown>>, key: string): string =>
  pipe(
    Record.get(args, key),
    Option.filter((value): value is string => typeof value === "string"),
    Option.getOrElse(() => ""),
  );

const eagerMcpName = (tool: string): Option.Option<string> =>
  Option.map(
    splitPrefixed(EAGER_MCP_PREFIX, EAGER_MCP_SEPARATOR, tool),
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
