import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import type { EnvValue, LoE } from "#/presets/audit-workflows/common-model.ts";
import { matchesPattern, parseExpression, singleTail } from "#/presets/expression-tree/index.ts";
import type { ContextExpr, Spanned } from "#/presets/expression-tree/index.ts";
import type { Document, Route } from "#/presets/yamlpath/index.ts";
import { offsetInsideComment, queryPretty } from "#/presets/yamlpath/index.ts";

import { displayEnv } from "./common.ts";

/**
 * Opening fence of a GitHub Actions expression.
 * @hime5 fu4.expressions.open-fence
 */
const OPEN = "${{";

/**
 * Closing fence of a GitHub Actions expression.
 * @hime5 fu4.expressions.close-fence
 */
const CLOSE = "}}";

/**
 * Quote that starts and ends a string literal in an expression, inside which braces do not close
 * the fence.
 * @hime5 fu4.expressions.string-quote
 */
const QUOTE = "'";

/**
 * Character that, doubled outside a string, ends an expression fence.
 * @hime5 fu4.expressions.closing-brace
 */
const BRACE = "}";

/**
 * Offset where scanning a text for fenced expressions begins.
 * @hime5 fu4.expressions.scan-start
 */
const START = 0;

/**
 * Step from one character to the following one while scanning.
 * @hime5 fu4.expressions.scan-step
 */
const NEXT = 1;

/**
 * Position in a default environment variable entry of the flag saying whether its value is fixed by
 * the runner.
 * @hime5 fu4.expressions.static-flag-index
 */
const STATIC_FLAG = 2;

/** Expression text taken from a document and whether it still carries its fences. */
export interface Extracted {
  readonly raw: string;
  readonly fenced: boolean;
}

/** Fenced expression found in a text with its start and end offsets. */
export interface FencedAt {
  readonly expr: Extracted;
  readonly start: number;
  readonly end: number;
}

/** Wraps raw expression text, noting whether it is wrapped in fences. */
export const extracted = (raw: string): Extracted => ({
  raw,
  fenced: Str.startsWith(OPEN)(raw) && Str.endsWith(CLOSE)(raw),
});

/** Strips the fences from an expression so its inner text can be parsed. */
export const asBare = (expr: Extracted): string => {
  if (!expr.fenced) {
    return expr.raw;
  }
  return Str.slice(OPEN.length, expr.raw.length - CLOSE.length)(expr.raw);
};

/** Parses an expression after stripping any fences, or gives nothing when it is not valid. */
export const parseBare = (raw: string): Option.Option<Spanned> => {
  const bare = asBare(extracted(raw));
  return Result.getSuccess(parseExpression(bare));
};

/** Reads the single character at an index of a text. */
const charAt =
  (view: string) =>
  (index: number): string =>
    Str.slice(index, index + NEXT)(view);

/** Finds where an expression fence closes, skipping braces inside string literals. */
const closingOf =
  (view: string) =>
  (index: number, inString: boolean): Option.Option<number> => {
    if (index >= view.length) {
      return Option.none();
    }
    const char = charAt(view)(index);
    if (char === QUOTE) {
      return closingOf(view)(index + NEXT, !inString);
    }
    if (!inString && char === BRACE && charAt(view)(index - NEXT) === BRACE) {
      return Option.some(index);
    }
    return closingOf(view)(index + NEXT, inString);
  };

/**
 * Builds the fenced expression that starts at an index, shifted by the offset the text was sliced
 * at.
 */
const fencedAt =
  (view: string, offset: number) =>
  (start: number): Option.Option<FencedAt> =>
    pipe(
      closingOf(view)(start, false),
      Option.map((end) => ({
        expr: { raw: Str.slice(start, end + NEXT)(view), fenced: true },
        start: start + offset,
        end: end + offset + NEXT,
      })),
    );

/** Finds the first fenced expression at or after an offset in a text. */
export const extractFenced =
  (text: string) =>
  (offset: number): Option.Option<FencedAt> => {
    const view = Str.slice(offset)(text);
    return pipe(view, Str.indexOf(OPEN), Option.flatMap(fencedAt(view, offset)));
  };

/**
 * Moves a found expression's offsets by a bias, to map a slice's positions back onto the full text.
 */
const shifted =
  (bias: number) =>
  (fenced: FencedAt): FencedAt => ({
    expr: fenced.expr,
    start: fenced.start + bias,
    end: fenced.end + bias,
  });

/** Finds every fenced expression in a text, in order. */
export const extractAllFenced = (text: string): readonly FencedAt[] =>
  Option.match(extractFenced(text)(START), {
    onNone: () => [],
    onSome: (first) => {
      if (first.end >= text.length) {
        return [first];
      }
      return [
        first,
        ...pipe(extractAllFenced(Str.slice(first.end)(text)), Arr.map(shifted(first.end))),
      ];
    },
  });

/** Text of a YAML node with its offsets in the document. */
interface Feature {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

/** Finds the fenced expressions in a node's text, skipping any that sit inside a YAML comment. */
const fencedInFeature =
  (document: Document, feature: Feature) =>
  (offset: number): readonly FencedAt[] =>
    Option.match(extractFenced(feature.text)(offset), {
      onNone: () => [],
      onSome: (next) => {
        const found = shifted(feature.start)(next);
        if (offsetInsideComment(document)(found.start)) {
          return fencedInFeature(document, feature)(next.start + NEXT);
        }
        if (found.end >= feature.end) {
          return [found];
        }
        return [found, ...fencedInFeature(document, feature)(next.end)];
      },
    });

/** Finds the fenced expressions in the node a YAML route points at. */
export const fencedInRoute =
  (document: Document) =>
  (route: Route): readonly FencedAt[] =>
    fencedInFeature(document, Result.getOrThrow(queryPretty(document)(route)))(START);

/**
 * Variables the runner sets for every job, with the context that mirrors each and whether its value
 * is fixed rather than controlled by the triggering event.
 * @hime5 fu4.expressions.default-environment-variables
 */
export const DEFAULT_ENVIRONMENT_VARIABLES: readonly (readonly [
  string,
  Option.Option<string>,
  boolean,
])[] = [
  ["CI", Option.none(), false],
  ["GITHUB_ACTION", Option.some("github.action"), true],
  ["GITHUB_ACTION_PATH", Option.some("github.action_path"), true],
  ["GITHUB_ACTION_REPOSITORY", Option.some("github.action_repository"), true],
  ["GITHUB_ACTIONS", Option.none(), true],
  ["GITHUB_ACTOR", Option.some("github.actor"), true],
  ["GITHUB_ACTOR_ID", Option.some("github.actor_id"), true],
  ["GITHUB_API_URL", Option.some("github.api_url"), true],
  ["GITHUB_BASE_REF", Option.some("github.base_ref"), true],
  ["GITHUB_ENV", Option.some("github.env"), true],
  ["GITHUB_EVENT_NAME", Option.some("github.event_name"), true],
  ["GITHUB_EVENT_PATH", Option.some("github.event_path"), true],
  ["GITHUB_GRAPHQL_URL", Option.some("github.graphql_url"), true],
  ["GITHUB_HEAD_REF", Option.some("github.head_ref"), true],
  ["GITHUB_JOB", Option.some("github.job"), true],
  ["GITHUB_OUTPUT", Option.none(), true],
  ["GITHUB_PATH", Option.some("github.path"), true],
  ["GITHUB_REF", Option.some("github.ref"), true],
  ["GITHUB_REF_NAME", Option.some("github.ref_name"), true],
  ["GITHUB_REF_PROTECTED", Option.some("github.ref_protected"), true],
  ["GITHUB_REF_TYPE", Option.some("github.ref_type"), true],
  ["GITHUB_REPOSITORY", Option.some("github.repository"), true],
  ["GITHUB_REPOSITORY_ID", Option.some("github.repository_id"), true],
  ["GITHUB_REPOSITORY_OWNER", Option.some("github.repository_owner"), true],
  ["GITHUB_REPOSITORY_OWNER_ID", Option.some("github.repository_owner_id"), true],
  ["GITHUB_RUN_ATTEMPT", Option.some("github.run_attempt"), true],
  ["GITHUB_RUN_ID", Option.some("github.run_id"), true],
  ["GITHUB_RUN_NUMBER", Option.some("github.run_number"), true],
  ["GITHUB_SERVER_URL", Option.some("github.server_url"), true],
  ["GITHUB_SHA", Option.some("github.sha"), true],
  ["GITHUB_TRIGGERING_ACTOR", Option.some("github.triggering_actor"), true],
  ["GITHUB_WORKFLOW", Option.some("github.workflow"), true],
  ["GITHUB_WORKFLOW_REF", Option.some("github.workflow_ref"), true],
  ["GITHUB_WORKFLOW_SHA", Option.some("github.workflow_sha"), true],
  ["GITHUB_WORKSPACE", Option.some("github.workspace"), true],
  ["RUNNER_ARCH", Option.some("runner.arch"), true],
  ["RUNNER_DEBUG", Option.some("runner.debug"), true],
  ["RUNNER_ENVIRONMENT", Option.some("runner.environment"), true],
  ["RUNNER_NAME", Option.some("runner.name"), true],
  ["RUNNER_OS", Option.some("runner.os"), true],
  ["RUNNER_TEMP", Option.some("runner.temp"), true],
  ["RUNNER_TOOL_CACHE", Option.some("runner.tool_cache"), true],
];

/**
 * Tells whether an env block defines a variable without any expression, or nothing when it does not
 * define it.
 */
const staticIn =
  (name: string) =>
  (env: LoE<ReadonlyMap<string, EnvValue>>): Option.Option<boolean> => {
    if (env.type === "expr") {
      return Option.some(false);
    }
    return pipe(
      Option.fromNullishOr(env.value.get(name)),
      Option.map((value) => Arr.isReadonlyArrayEmpty(extractAllFenced(displayEnv(value)))),
    );
  };

/**
 * Tells whether the nearest env block that defines a variable gives it a value free of expressions.
 */
const envLookup =
  (envs: readonly LoE<ReadonlyMap<string, EnvValue>>[]) =>
  (name: string): boolean =>
    pipe(
      envs,
      Arr.findFirst(staticIn(name)),
      Option.getOrElse(() => false),
    );

/**
 * Tells whether an env context reference resolves to a value an attacker cannot influence, using
 * runner defaults and then the env blocks in scope.
 */
export const envIsStatic =
  (context: ContextExpr) =>
  (envs: readonly LoE<ReadonlyMap<string, EnvValue>>[]): boolean =>
    pipe(
      DEFAULT_ENVIRONMENT_VARIABLES,
      Arr.findFirst(([name]) => matchesPattern(`env.${name}`)(context)),
      Option.match({
        onNone: () => pipe(singleTail(context), Option.exists(envLookup(envs))),
        onSome: (entry) => entry[STATIC_FLAG],
      }),
    );
