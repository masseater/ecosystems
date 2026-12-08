import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Order,
  Path,
  Result,
  Schema,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import { AUDITS } from "#/presets/audit-workflows/concerns/index.ts";

import { parseRepository } from "./common.ts";
import { loadConfig } from "./config-decode.ts";
import { evaluateControl } from "./control.ts";
import { parsePattern, patternKey, patternMatches, urlRef, usesRef } from "./uses.ts";
import type { UsesPattern } from "./uses.ts";
import { FIXTURE, Recorded, verdictOf } from "./zizmor-units.test.support.ts";
import type { Outcome, RecordedPattern, Units } from "./zizmor-units.test.support.ts";

/** One recorded zizmor unit test of a given kind, as read from the fixture. */
type Case<Kind extends keyof Units> = Units[Kind][number];

/**
 * Turns a recorded uses pattern into the pattern the audit uses, with a missing subpath as an
 * absent option.
 */
const patternOf = (recorded: RecordedPattern): UsesPattern => {
  if (recorded.type === "exact-with-ref") {
    return { ...recorded, subpath: Option.fromNullishOr(recorded.subpath) };
  }
  return recorded;
};

/**
 * Turns a uses pattern back into the recorded JSON shape, so it compares with zizmor's expected
 * value.
 */
const patternJson = (pattern: UsesPattern): unknown => {
  if (pattern.type === "exact-with-ref") {
    return { ...pattern, subpath: Option.getOrNull(pattern.subpath) };
  }
  return pattern;
};

/** Splits a recorded remote URL into the parts a URL reference is built from. */
const remoteOf = (
  text: string,
): { href: string; protocol: string; hostname: string; pathname: string } => {
  const url = new URL(text);
  return { href: url.href, protocol: url.protocol, hostname: url.hostname, pathname: url.pathname };
};

/**
 * Whether a recorded pattern matches a parsed uses reference, or "unparsed" when the reference does
 * not parse.
 */
const usesMatched = (found: Case<"usesPatternMatchesUses">): unknown =>
  Result.match(parseRepository(found.uses), {
    onFailure: () => "unparsed",
    onSuccess: (uses) => patternMatches(patternOf(found.pattern))(usesRef(uses)),
  });

/**
 * Result of evaluating a recorded control against a parsed uses reference, or "unparsed" when it
 * does not parse.
 */
const evaluated = (found: Case<"controlEval">): unknown =>
  Result.match(parseRepository(found.uses), {
    onFailure: () => "unparsed",
    onSuccess: (uses) =>
      evaluateControl({ uses, comments: [], inputs: new Map(found.inputs) })(found.control),
  });

/** Sort order of uses patterns by their specificity key, as zizmor orders them. */
const patternOrder = Order.mapInput(
  Order.Tuple([Order.Number, Order.Array(Order.String)]),
  patternKey,
);

/** Compares the pattern parsed from a recorded input with what zizmor parsed. */
const parsedPattern = (found: Case<"usesPatternParse">): Outcome => ({
  id: found.id,
  want: found.result,
  have: pipe(
    Result.getSuccess(parsePattern(found.input)),
    Option.map(patternJson),
    Option.getOrNull,
  ),
});

/** Compares the sorted order of recorded patterns with zizmor's order. */
const ordered = (found: Case<"usesPatternOrder">): Outcome => {
  const patterns = pipe(found.input, Arr.map(patternOf));
  return {
    id: found.id,
    want: found.output,
    have: pipe(Arr.sort(patterns, patternOrder), Arr.map(patternJson)),
  };
};

/** Compares whether a pattern matches a reference taken from a remote URL with zizmor's result. */
const urlMatched = (found: Case<"usesPatternMatchesUrl">): Outcome => {
  const ref = urlRef(remoteOf(found.url))(found.gitRef);
  return { id: found.id, want: found.result, have: patternMatches(patternOf(found.pattern))(ref) };
};

/**
 * Identifiers of every audit fu4 implements, which a config may name in its rules.
 * @hime5 fu4.test.zizmor-units-uses.known-audits
 */
const KNOWN_AUDITS = pipe(
  AUDITS,
  Arr.map((audit) => audit.ident),
);

/** Compares whether a recorded config instance loads with zizmor's schema verdict. */
const configLoaded = (found: Case<"configSchema">): Outcome => ({
  id: found.id,
  want: found.valid,
  have: Result.isSuccess(loadConfig(KNOWN_AUDITS)(found.instance.rules)),
});

/** Collects the expected and actual result of every recorded unit test across all kinds. */
const outcomesOf = (units: Units): readonly Outcome[] => [
  ...pipe(units.usesPatternParse, Arr.map(parsedPattern)),
  ...pipe(units.usesPatternOrder, Arr.map(ordered)),
  ...pipe(units.usesPatternMatchesUrl, Arr.map(urlMatched)),
  ...pipe(
    units.usesPatternMatchesUses,
    Arr.map((found) => ({ id: found.id, want: found.result, have: usesMatched(found) })),
  ),
  ...pipe(
    units.controlEval,
    Arr.map((found) => ({ id: found.id, want: found.result, have: evaluated(found) })),
  ),
  ...pipe(units.configSchema, Arr.map(configLoaded)),
];

/**
 * Directory of the test file, where the fixture path is resolved from.
 * @hime5 fu4.test.zizmor-units-uses.here
 */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/**
 * Runtime with the Node services the test reads the fixture through.
 * @hime5 fu4.test.zizmor-units-uses.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("matches zizmor's unit tests for uses patterns, controls and config", () =>
  Effect.gen(function* matchesZizmorUses() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, FIXTURE));
    const units = yield* Schema.decodeEffect(Recorded)(text);
    const verdict = verdictOf([])(outcomesOf(units));

    expect(verdict).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));
