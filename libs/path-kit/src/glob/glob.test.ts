import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Option, String as Str } from "effect";
import { array, boolean, constantFrom, oneof, record, tuple } from "fast-check";

import { matcher, selects } from "./glob.ts";

/** @hime5 path-kit.test.glob.runs */
const RUNS = 100;

/** @hime5 path-kit.test.glob.zero */
const ZERO = 0;

/** @hime5 path-kit.test.glob.one */
const ONE = 1;

/** @hime5 path-kit.test.glob.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 path-kit.test.glob.slash */
const SLASH = "/";

/** @hime5 path-kit.test.glob.star */
const STAR = "*";

/** @hime5 path-kit.test.glob.globstar */
const GLOBSTAR = "**";

/** @hime5 path-kit.test.glob.negation */
const NEGATION = "!";

/** @hime5 path-kit.test.glob.star-dot */
const STAR_DOT = "*.";

/** @hime5 path-kit.test.glob.max-depth */
const MAX_DEPTH = 4;

/** @hime5 path-kit.test.glob.authority */
const AUTHORITY = "libs/path-kit/AGENTS.md and masseater/masseater.dev#2281 Section 4";

/** @hime5 path-kit.test.glob.names */
const NAMES: readonly string[] = ["src", "lib", "gen", "a", "b", ".hidden"];

/** @hime5 path-kit.test.glob.extensions */
const EXTENSIONS: readonly string[] = ["ts", "md", "json"];

/** @hime5 path-kit.test.glob.pattern-tokens */
const PATTERN_TOKENS: readonly string[] = [
  "src",
  "lib",
  "gen",
  "a",
  "b",
  ".hidden",
  "a.ts",
  ".hidden.md",
  STAR,
  "*.ts",
  "*.md",
  "*.json",
  GLOBSTAR,
];

/** @hime5 path-kit.test.glob.cursor */
interface MatchCursor {
  readonly patIndex: number;
  readonly pathIndex: number;
}

/** @hime5 path-kit.test.glob.path-segment-arb */
const pathSegmentArb = oneof(
  constantFrom(...NAMES),
  tuple(constantFrom(...NAMES), constantFrom(...EXTENSIONS)).map(([name, ext]) => `${name}.${ext}`),
);

/** @hime5 path-kit.test.glob.path-arb */
const pathArb = array(pathSegmentArb, { minLength: ONE, maxLength: MAX_DEPTH }).map((parts) =>
  Arr.join(parts, SLASH),
);

const collapseGlobstars = (tokens: readonly string[]): readonly string[] => {
  const result: string[] = [];
  for (const token of tokens) {
    const isDuplicate = token === GLOBSTAR && result.at(result.length - ONE) === GLOBSTAR;
    if (!isDuplicate) {
      result.push(token);
    }
  }
  return result;
};

/** @hime5 path-kit.test.glob.pattern-arb */
const patternArb = array(constantFrom(...PATTERN_TOKENS), {
  minLength: ONE,
  maxLength: MAX_DEPTH,
}).map((tokens) => Arr.join(collapseGlobstars(tokens), SLASH));

const formatRule = ([negated, pattern]: readonly [boolean, string]): string => {
  if (negated) {
    return `${NEGATION}${pattern}`;
  }
  return pattern;
};

/** @hime5 path-kit.test.glob.rule-arb */
const ruleArb = tuple(boolean(), patternArb).map((pair) => formatRule(pair));

const matchSingleSegment = (patternSegment: string, pathSegment: string): boolean => {
  if (patternSegment === STAR) {
    return pathSegment.length > ZERO;
  }
  if (Str.startsWith(STAR_DOT)(patternSegment)) {
    const suffix = Str.slice(STAR.length)(patternSegment);
    return pathSegment.length >= suffix.length && Str.endsWith(suffix)(pathSegment);
  }
  return patternSegment === pathSegment;
};

const matchSegmentList = (
  patternParts: readonly string[],
  pathParts: readonly string[],
  cursor: MatchCursor,
): boolean => {
  if (cursor.patIndex === patternParts.length && cursor.pathIndex === pathParts.length) {
    return true;
  }
  return Option.match(Arr.get(patternParts, cursor.patIndex), {
    onNone: () => false,
    onSome: (current) => {
      if (current === GLOBSTAR) {
        if (cursor.patIndex === patternParts.length - ONE) {
          return cursor.pathIndex < pathParts.length;
        }
        return (
          matchSegmentList(patternParts, pathParts, {
            patIndex: cursor.patIndex + ONE,
            pathIndex: cursor.pathIndex,
          }) ||
          (cursor.pathIndex < pathParts.length &&
            matchSegmentList(patternParts, pathParts, {
              patIndex: cursor.patIndex,
              pathIndex: cursor.pathIndex + ONE,
            }))
        );
      }
      return Option.match(Arr.get(pathParts, cursor.pathIndex), {
        onNone: () => false,
        onSome: (segment) =>
          matchSingleSegment(current, segment) &&
          matchSegmentList(patternParts, pathParts, {
            patIndex: cursor.patIndex + ONE,
            pathIndex: cursor.pathIndex + ONE,
          }),
      });
    },
  });
};

const matchOneSpec = (pattern: string, candidate: string): boolean =>
  matchSegmentList(Str.split(pattern, SLASH), Str.split(candidate, SLASH), {
    patIndex: ZERO,
    pathIndex: ZERO,
  });

const matchAnySpec = (patterns: readonly string[], candidate: string): boolean => {
  for (const pattern of patterns) {
    if (matchOneSpec(pattern, candidate)) {
      return true;
    }
  }
  return false;
};

const observedAt = (observations: readonly Observation[], checkpoint: string): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === checkpoint) {
      return entry.value;
    }
  }
  return { missingCheckpoint: checkpoint };
};

const checkResult = (
  observations: readonly Observation[],
  law: string,
  expected: unknown,
): Verdict => differs("result", law, observedAt(observations, "result"), expected) ?? pass;

oracleProperty({
  id: "path-kit.glob.matcher",
  owns: ["src/glob/glob.ts#matcher"],
  law: {
    statement:
      "matcher(patterns)(path) returns true iff at least one pattern matches path with dot-prefixed segments eligible for wildcards, and false when patterns is empty.",
    authority: AUTHORITY,
    limits:
      "Evaluated on patterns composed of literals, single-segment *, suffix *.ext, and globstar **.",
  },
  histories: {
    arbitrary: record({
      patterns: array(patternArb, { minLength: ZERO, maxLength: MAX_DEPTH }),
      path: pathArb,
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => matchAnySpec(plan.patterns, plan.path),
  driver: (plan, observe) => {
    observe("result", matcher(plan.patterns)(plan.path));
  },
  check: (_plan, observations, expected) =>
    checkResult(observations, "matcher disjunctive dot-enabled glob matching", expected),
});

oracleProperty({
  id: "path-kit.glob.selects",
  owns: ["src/glob/glob.ts#selects"],
  law: {
    statement:
      "selects(patterns)(path) returns true iff at least one non-negated pattern matches path and no '!'-prefixed pattern matches path.",
    authority: AUTHORITY,
    limits:
      "Exclusions override inclusions regardless of order; only single leading '!' negation is tested.",
  },
  histories: {
    arbitrary: record({
      patterns: array(ruleArb, { minLength: ZERO, maxLength: MAX_DEPTH }),
      path: pathArb,
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => {
    const included: string[] = [];
    const excluded: string[] = [];
    for (const pattern of plan.patterns) {
      if (Str.startsWith(NEGATION)(pattern)) {
        excluded.push(Str.slice(NEGATION.length)(pattern));
      } else {
        included.push(pattern);
      }
    }
    return matchAnySpec(included, plan.path) && !matchAnySpec(excluded, plan.path);
  },
  driver: (plan, observe) => {
    observe("result", selects(plan.patterns)(plan.path));
  },
  check: (_plan, observations, expected) =>
    checkResult(observations, "selects inclusion minus negation", expected),
});
