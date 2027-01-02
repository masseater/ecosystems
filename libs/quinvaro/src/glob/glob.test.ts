import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Option, String as Str, pipe } from "effect";
import { array, boolean, constantFrom, oneof, record } from "fast-check";

import { matcher, selects } from "./glob.ts";

/** @hime5 quinvaro.test.glob.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.glob.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 quinvaro.test.glob.start */
const START = 0;

/** @hime5 quinvaro.test.glob.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.glob.min-length */
const MIN_LENGTH = 1;

/** @hime5 quinvaro.test.glob.step */
const STEP = 1;

/** @hime5 quinvaro.test.glob.from-end */
const FROM_END = 1;

/** @hime5 quinvaro.test.glob.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.glob.slash */
const SLASH = "/";

/** @hime5 quinvaro.test.glob.star */
const STAR = "*";

/** @hime5 quinvaro.test.glob.globstar */
const GLOBSTAR = "**";

/** @hime5 quinvaro.test.glob.negation */
const NEGATION = "!";

/** @hime5 quinvaro.test.glob.star-dot */
const STAR_DOT = "*.";

/** @hime5 quinvaro.test.glob.max-depth */
const MAX_DEPTH = 4;

/** @hime5 quinvaro.test.glob.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2281 Section 4";

/** @hime5 quinvaro.test.glob.names */
const NAMES: readonly string[] = ["src", "lib", "gen", "a", "b", ".hidden", "#c"];

/** @hime5 quinvaro.test.glob.extensions */
const EXTENSIONS: readonly string[] = ["ts", "md", "json"];

/** @hime5 quinvaro.test.glob.pattern-tokens */
const PATTERN_TOKENS: readonly string[] = [
  "#c",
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

/** @hime5 quinvaro.test.glob.cursor */
interface MatchCursor {
  readonly patIndex: number;
  readonly pathIndex: number;
}

/** @hime5 quinvaro.test.glob.file-names */
const FILE_NAMES: readonly string[] = pipe(
  NAMES,
  Arr.flatMap((name) =>
    pipe(
      EXTENSIONS,
      Arr.map((extension) => `${name}.${extension}`),
    ),
  ),
);

/** @hime5 quinvaro.test.glob.path-arb */
const pathArb = array(oneof(constantFrom(...NAMES), constantFrom(...FILE_NAMES)), {
  minLength: MIN_LENGTH,
  maxLength: MAX_DEPTH,
});

const pathOf = (segments: readonly string[]): string => Arr.join(segments, SLASH);

const collapseGlobstars = (tokens: readonly string[]): readonly string[] => {
  const result: string[] = [];
  for (const token of tokens) {
    const isDuplicate = token === GLOBSTAR && result.at(result.length - STEP) === GLOBSTAR;
    if (!isDuplicate) {
      result.push(token);
    }
  }
  return result;
};

/** @hime5 quinvaro.test.glob.pattern-arb */
const patternArb = array(constantFrom(...PATTERN_TOKENS), {
  minLength: MIN_LENGTH,
  maxLength: MAX_DEPTH,
});

const patternOf = (tokens: readonly string[]): string => pathOf(collapseGlobstars(tokens));

const patternsOf = Arr.map(patternOf);

/** @hime5 quinvaro.test.glob.rule */
interface Rule {
  readonly isNegated: boolean;
  readonly tokens: readonly string[];
}

const formatRule = ({ isNegated, tokens }: Rule): string => {
  if (isNegated) {
    return `${NEGATION}${patternOf(tokens)}`;
  }
  return patternOf(tokens);
};

const formatRules = Arr.map(formatRule);

/** @hime5 quinvaro.test.glob.rule-arb */
const ruleArb = record({ isNegated: boolean(), tokens: patternArb });

const matchSingleSegment = (patternSegment: string, pathSegment: string): boolean => {
  if (patternSegment === STAR) {
    return pathSegment.length > EMPTY_LENGTH;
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
  return Option.exists(Arr.get(patternParts, cursor.patIndex), (current) => {
    if (current === GLOBSTAR) {
      if (cursor.patIndex === patternParts.length - STEP) {
        return cursor.pathIndex < pathParts.length;
      }
      return (
        matchSegmentList(patternParts, pathParts, {
          patIndex: cursor.patIndex + STEP,
          pathIndex: cursor.pathIndex,
        }) ||
        (cursor.pathIndex < pathParts.length &&
          matchSegmentList(patternParts, pathParts, {
            patIndex: cursor.patIndex,
            pathIndex: cursor.pathIndex + STEP,
          }))
      );
    }
    return Option.exists(
      Arr.get(pathParts, cursor.pathIndex),
      (segment) =>
        matchSingleSegment(current, segment) &&
        matchSegmentList(patternParts, pathParts, {
          patIndex: cursor.patIndex + STEP,
          pathIndex: cursor.pathIndex + STEP,
        }),
    );
  });
};

const matchOneSpec = (pattern: string, candidate: string): boolean =>
  matchSegmentList(Str.split(pattern, SLASH), Str.split(candidate, SLASH), {
    patIndex: START,
    pathIndex: START,
  });

const matchAnySpec = (patterns: readonly string[], candidate: string): boolean => {
  for (const pattern of patterns) {
    if (matchOneSpec(pattern, candidate)) {
      return true;
    }
  }
  return false;
};

/** @hime5 quinvaro.test.glob.overridden */
const OVERRIDDEN = "an exclusion matches an included path";

/** @hime5 quinvaro.test.glob.sides */
interface Sides {
  readonly isIncluded: boolean;
  readonly isExcluded: boolean;
}

/** @hime5 quinvaro.test.glob.selection */
interface Selection {
  readonly rules: readonly Rule[];
  readonly path: readonly string[];
}

const sidesOf = ({ rules, path }: Selection): Sides => {
  const matching = pipe(
    rules,
    Arr.filter(({ tokens }) => matchOneSpec(patternOf(tokens), pathOf(path))),
  );
  return {
    isIncluded: pipe(
      matching,
      Arr.some(({ isNegated }) => !isNegated),
    ),
    isExcluded: pipe(
      matching,
      Arr.some(({ isNegated }) => isNegated),
    ),
  };
};

const starsFor = Arr.map((): string => STAR);

const excludedLast = ({ rules, path }: Selection): Selection => ({
  rules: [
    ...rules.slice(-FROM_END),
    { isNegated: false, tokens: starsFor(path) },
    { isNegated: true, tokens: [GLOBSTAR] },
  ],
  path,
});

const excludedFirst = ({ rules, path }: Selection): Selection => ({
  rules: [
    { isNegated: true, tokens: starsFor(path) },
    ...rules.slice(-FROM_END),
    { isNegated: false, tokens: [GLOBSTAR] },
  ],
  path,
});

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
  id: "quinvaro.glob.matcher",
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
      patterns: array(patternArb, { minLength: EMPTY_LENGTH, maxLength: MAX_DEPTH }),
      path: pathArb,
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
    fixed: [
      {
        name: "hash-prefixed literal pattern",
        history: { patterns: [["#c"]], path: ["#c"] },
      },
    ],
  },
  model: (plan) => matchAnySpec(patternsOf(plan.patterns), pathOf(plan.path)),
  driver: (plan, observe) => {
    observe("result", matcher(patternsOf(plan.patterns))(pathOf(plan.path)));
  },
  check: (_plan, observations, expected) =>
    checkResult(observations, "matcher disjunctive dot-enabled glob matching", expected),
});

oracleProperty({
  id: "quinvaro.glob.selects",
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
      rules: array(ruleArb, { minLength: EMPTY_LENGTH, maxLength: MAX_DEPTH }),
      path: pathArb,
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
    fixed: [
      {
        name: "hash-prefixed literal rule",
        history: { rules: [{ isNegated: false, tokens: ["#c"] }], path: ["#c"] },
      },
    ],
    states: [OVERRIDDEN],
    constructed: [
      { name: "an exclusion after the inclusion", enters: [OVERRIDDEN], build: excludedLast },
      { name: "an exclusion before the inclusion", enters: [OVERRIDDEN], build: excludedFirst },
    ],
  },
  model: (plan) => {
    const { isIncluded, isExcluded } = sidesOf(plan);
    return isIncluded && !isExcluded;
  },
  driver: (plan, observe) => {
    const { isIncluded, isExcluded } = sidesOf(plan);
    if (isIncluded && isExcluded) {
      observe("reach", OVERRIDDEN);
    }
    observe("result", selects(formatRules(plan.rules))(pathOf(plan.path)));
  },
  check: (_plan, observations, expected) =>
    checkResult(observations, "selects inclusion minus negation", expected),
});
