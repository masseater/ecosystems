import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import { ANY_MCP_TOOL, KNOWN_CLAUDE_TOOLS, antigravityToolsOf } from "#/antigravity/index.ts";

import type { TriggerData } from "./definition.ts";

/**
 * Claude hook matchers that already mean every tool.
 * @hime5 agent-effect-plugins.antigravity-matcher.all-tools
 */
const ALL_TOOLS: ReadonlySet<string> = new Set(["", "*"]);

/**
 * Detects a Claude matcher aimed at MCP tools, so the Antigravity MCP tool names are added.
 * @hime5 agent-effect-plugins.antigravity-matcher.mcp-word
 */
const MCP_WORD = /mcp/iu;

/**
 * Characters to escape when an Antigravity tool name goes into a regular expression.
 * @hime5 agent-effect-plugins.antigravity-matcher.regex-special
 */
const REGEX_SPECIAL = /[$()*+.?[\\\]^{|}]/gu;

/**
 * Antigravity matcher for a hook: none when it matches no tool, an empty inner option when it
 * matches every tool, otherwise a regular expression.
 */
export type Matcher = Option.Option<Option.Option<string>>;

/** Turns a condition into an option, for choosing between branches with Option.match. */
export const when = (condition: boolean): Option.Option<true> =>
  Option.liftPredicate(true as const, () => condition);

/** Escapes regular expression characters in a tool name. */
const escaped = Str.replaceAll(REGEX_SPECIAL, String.raw`\$&`);

/** Turns one Antigravity tool name into a pattern, keeping the wildcard MCP pattern as written. */
const patternOf = (name: string): string =>
  Option.match(when(Arr.contains(ANY_MCP_TOOL, name)), {
    onNone: () => escaped(name),
    onSome: () => name,
  });

/** Joins tool names into one anchored alternation, or nothing when there are none. */
const anchored = (names: readonly string[]): Option.Option<string> =>
  pipe(
    Option.liftPredicate(Arr.dedupe(names), Arr.isReadonlyArrayNonEmpty),
    Option.map((list) => `^(${pipe(list, Arr.map(patternOf), Arr.join("|"))})$`),
  );

/**
 * Matcher result for a hook that runs on every tool.
 * @hime5 agent-effect-plugins.antigravity-matcher.every-tool
 */
const EVERY_TOOL: Matcher = Option.some(Option.none());

/** Builds a matcher limited to the given Antigravity tool names. */
const someMatcher = (names: readonly string[]): Matcher => Option.map(anchored(names), Option.some);

/** Compiles a Claude matcher as a regular expression, or nothing when it does not compile. */
const regexOf = (matcher: string): Option.Option<RegExp> =>
  Result.getSuccess(Result.try(() => new RegExp(matcher, "u")));

/**
 * Translates a Claude matcher regex into the Antigravity tools whose Claude counterparts it
 * matches, plus MCP tools when it mentions MCP.
 */
const fromRegex = (matcher: string, regex: RegExp): Matcher => {
  const known = pipe(
    KNOWN_CLAUDE_TOOLS,
    Arr.filter((tool) => regex.test(tool)),
    Arr.flatMap(antigravityToolsOf),
  );
  const mcp = pipe(
    when(MCP_WORD.test(matcher)),
    Option.map(() => ANY_MCP_TOOL),
    Option.getOrElse((): readonly string[] => []),
  );
  return someMatcher([...known, ...mcp]);
};

/** Translates a Claude matcher string, treating empty, a star or an invalid regex as every tool. */
const fromMatcher = (matcher: string): Matcher =>
  pipe(
    Option.liftPredicate(matcher, (text) => !ALL_TOOLS.has(text)),
    Option.flatMap(regexOf),
    Option.match({ onNone: () => EVERY_TOOL, onSome: (regex) => fromRegex(matcher, regex) }),
  );

/** Translates an explicit list of Claude tools into Antigravity tool names. */
const fromTools = (tools: readonly string[]): Matcher =>
  someMatcher(pipe(tools, Arr.flatMap(antigravityToolsOf)));

/** Works out the Antigravity matcher of a hook trigger from its tool list or Claude matcher. */
export const matcherOf = (trigger: TriggerData): Matcher =>
  pipe(
    Option.fromUndefinedOr(trigger.tools),
    Option.match({
      onSome: fromTools,
      onNone: () =>
        pipe(
          Option.fromUndefinedOr(trigger.matcher),
          Option.match({ onNone: () => EVERY_TOOL, onSome: fromMatcher }),
        ),
    }),
  );
