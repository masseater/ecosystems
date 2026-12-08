import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import { ANY_MCP_TOOL, KNOWN_CLAUDE_TOOLS, antigravityToolsOf } from "#/antigravity/index.ts";

import type { TriggerData } from "./definition.ts";

/** @hime5 agent-effect-plugins.antigravity-matcher.all-tools Claude hook matchers that already mean every tool. */
const ALL_TOOLS: ReadonlySet<string> = new Set(["", "*"]);

/** @hime5 agent-effect-plugins.antigravity-matcher.mcp-word Detects a Claude matcher aimed at MCP tools, so the Antigravity MCP tool names are added. */
const MCP_WORD = /mcp/iu;

/** @hime5 agent-effect-plugins.antigravity-matcher.regex-special Characters to escape when an Antigravity tool name goes into a regular expression. */
const REGEX_SPECIAL = /[$()*+.?[\\\]^{|}]/gu;

export type Matcher = Option.Option<Option.Option<string>>;

export const when = (condition: boolean): Option.Option<true> =>
  Option.liftPredicate(true as const, () => condition);

const escaped = Str.replaceAll(REGEX_SPECIAL, String.raw`\$&`);

const patternOf = (name: string): string =>
  Option.match(when(Arr.contains(ANY_MCP_TOOL, name)), {
    onNone: () => escaped(name),
    onSome: () => name,
  });

const anchored = (names: readonly string[]): Option.Option<string> =>
  pipe(
    Option.liftPredicate(Arr.dedupe(names), Arr.isReadonlyArrayNonEmpty),
    Option.map((list) => `^(${pipe(list, Arr.map(patternOf), Arr.join("|"))})$`),
  );

/** @hime5 agent-effect-plugins.antigravity-matcher.every-tool Matcher result for a hook that runs on every tool. */
const EVERY_TOOL: Matcher = Option.some(Option.none());

const someMatcher = (names: readonly string[]): Matcher => Option.map(anchored(names), Option.some);

const regexOf = (matcher: string): Option.Option<RegExp> =>
  Result.getSuccess(Result.try(() => new RegExp(matcher, "u")));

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

const fromMatcher = (matcher: string): Matcher =>
  pipe(
    Option.liftPredicate(matcher, (text) => !ALL_TOOLS.has(text)),
    Option.flatMap(regexOf),
    Option.match({ onNone: () => EVERY_TOOL, onSome: (regex) => fromRegex(matcher, regex) }),
  );

const fromTools = (tools: readonly string[]): Matcher =>
  someMatcher(pipe(tools, Arr.flatMap(antigravityToolsOf)));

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
