import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Number as Num, Option, String as Str, pipe } from "effect";
import { array, constant, constantFrom, oneof, record } from "fast-check";

import {
  ancestors,
  baseName,
  extensionOf,
  join,
  joinAll,
  parent,
  segments,
  toPosix,
} from "./path.ts";

/** @hime5 quinvaro.test.path.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.path.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 quinvaro.test.path.start */
const START = 0;

/** @hime5 quinvaro.test.path.nearest-index */
const NEAREST_INDEX = 0;

/** @hime5 quinvaro.test.path.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.path.min-length */
const MIN_LENGTH = 1;

/** @hime5 quinvaro.test.path.step */
const STEP = 1;

/** @hime5 quinvaro.test.path.root-length */
const ROOT_LENGTH = 1;

/** @hime5 quinvaro.test.path.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.path.slash */
const SLASH = "/";

/** @hime5 quinvaro.test.path.backslash */
const BACKSLASH = "\\";

/** @hime5 quinvaro.test.path.max-parts */
const MAX_PARTS = 6;

/** @hime5 quinvaro.test.path.max-mixed-length */
const MAX_MIXED_LENGTH = 12;

/** @hime5 quinvaro.test.path.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2281 Section 4";

/** @hime5 quinvaro.test.path.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

const observedAt = (observations: readonly Observation[], checkpoint: string): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === checkpoint) {
      return entry.value;
    }
  }
  return { missingCheckpoint: checkpoint };
};

const checkField = ({ observations, checkpoint, law, expected }: FieldCheck): Verdict =>
  differs(checkpoint, law, observedAt(observations, checkpoint), expected) ?? pass;

const combineVerdicts = (verdicts: readonly Verdict[]): Verdict => {
  for (const verdict of verdicts) {
    if (verdict.kind === "violation") {
      return verdict;
    }
  }
  return pass;
};

/** @hime5 quinvaro.test.path.segment-chars */
const SEGMENT_CHARS: readonly string[] = ["a", "b", "c", "0", "1", "-", "_", "."];

/** @hime5 quinvaro.test.path.segment-arb */
const segmentArb = array(constantFrom(...SEGMENT_CHARS), {
  minLength: EMPTY_LENGTH,
  maxLength: MAX_PARTS,
}).map((chars) => Arr.join(chars, ""));

/** @hime5 quinvaro.test.path.path-arb */
const pathArb = array(segmentArb, { minLength: MIN_LENGTH, maxLength: MAX_PARTS }).map((parts) =>
  Arr.join(parts, SLASH),
);

/** @hime5 quinvaro.test.path.empty-or-path-arb */
const emptyOrPathArb = oneof(constant(""), pathArb);

/** @hime5 quinvaro.test.path.parent-path-arb */
const parentPathArb = oneof(
  constant(""),
  constant(SLASH),
  pathArb,
  pathArb.map((path) => `${path}${SLASH}`),
);

/** @hime5 quinvaro.test.path.trailing-slash-path-arb */
const trailingSlashPathArb = pathArb.map((value) => `${value}${SLASH}`);

/** @hime5 quinvaro.test.path.base-name-path-arb */
const baseNamePathArb = oneof(constant(""), constant("///"), trailingSlashPathArb, pathArb);

/** @hime5 quinvaro.test.path.mixed-sep-chars */
const MIXED_SEP_CHARS: readonly string[] = ["a", "b", "0", ".", SLASH, BACKSLASH];

/** @hime5 quinvaro.test.path.mixed-sep-arb */
const mixedSepArb = array(constantFrom(...MIXED_SEP_CHARS), {
  minLength: EMPTY_LENGTH,
  maxLength: MAX_MIXED_LENGTH,
}).map((chars) => Arr.join(chars, ""));

const charAt = (input: string, index: number): string =>
  pipe(
    input,
    Str.at(index),
    Option.getOrElse(() => ""),
  );

const replaceBackslashes = (input: string): string => Arr.join(Str.split(input, BACKSLASH), SLASH);

const slashIndices = (input: string): readonly number[] => {
  const indices: number[] = [];
  for (let index = START; index < input.length; index += STEP) {
    if (charAt(input, index) === SLASH) {
      indices.push(index);
    }
  }
  return indices;
};

const trimmedEnd = (input: string): string => {
  let end = input.length;
  while (end > ROOT_LENGTH && charAt(input, end - STEP) === SLASH) {
    end -= STEP;
  }
  return Str.slice(START, end)(input);
};

const prefixesSpec = (input: string): readonly string[] => {
  const trimmed = trimmedEnd(input);
  return pipe(
    slashIndices(trimmed),
    Arr.map((index) => Str.slice(START, Num.max(index, ROOT_LENGTH))(trimmed)),
    Arr.map(trimmedEnd),
    Arr.filter((prefix) => prefix !== trimmed),
    Arr.reverse,
    Arr.dedupe,
  );
};

const ancestorsSpec = (input: string): readonly string[] => [...prefixesSpec(input), ""];

const baseNameSpec = (input: string): string => {
  let end = input.length;
  while (end > START && charAt(input, end - STEP) === SLASH) {
    end -= STEP;
  }
  let start = end;
  while (start > START && charAt(input, start - STEP) !== SLASH) {
    start -= STEP;
  }
  return Str.slice(start, end)(input);
};

oracleProperty({
  id: "quinvaro.to-posix",
  owns: ["src/path/path.ts#toPosix"],
  law: {
    statement:
      "toPosix replaces every backslash with a forward slash, preserves all other characters, and is idempotent.",
    authority: AUTHORITY,
    limits:
      "Evaluated on finite ASCII strings containing letters, digits, dots, slashes, and backslashes.",
  },
  histories: {
    arbitrary: record({ path: mixedSepArb }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => {
    const normalized = replaceBackslashes(plan.path);
    return { result: normalized, idempotent: normalized, hasBackslash: false };
  },
  driver: (plan, observe) => {
    const normalized = toPosix(plan.path);
    observe("result", normalized);
    observe("idempotent", toPosix(normalized));
    observe("hasBackslash", Str.includes(BACKSLASH)(normalized));
  },
  check: (_plan, observations, expected) =>
    combineVerdicts([
      checkField({
        observations,
        checkpoint: "result",
        law: "toPosix substitution",
        expected: expected.result,
      }),
      checkField({
        observations,
        checkpoint: "idempotent",
        law: "toPosix idempotence",
        expected: expected.idempotent,
      }),
      checkField({
        observations,
        checkpoint: "hasBackslash",
        law: "toPosix removes backslashes",
        expected: expected.hasBackslash,
      }),
    ]),
});

oracleProperty({
  id: "quinvaro.segments-and-join-all",
  owns: ["src/path/path.ts#segments", "src/path/path.ts#joinAll"],
  law: {
    statement:
      "joinAll and segments are exact inverses between non-empty arrays of slash-free segments and slash-separated path strings.",
    authority: AUTHORITY,
    limits: "Generated segments contain no forward slash characters.",
  },
  histories: {
    arbitrary: record({
      parts: array(segmentArb, { minLength: MIN_LENGTH, maxLength: MAX_PARTS }),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => {
    let joined = "";
    for (const [index, part] of plan.parts.entries()) {
      if (index > START) {
        joined += SLASH;
      }
      joined += part;
    }
    return { joined, roundtrip: [...plan.parts] };
  },
  driver: (plan, observe) => {
    const joined = joinAll(plan.parts);
    observe("joined", joined);
    observe("roundtrip", [...segments(joined)]);
  },
  check: (_plan, observations, expected) =>
    combineVerdicts([
      checkField({
        observations,
        checkpoint: "joined",
        law: "joinAll inserts slashes",
        expected: expected.joined,
      }),
      checkField({
        observations,
        checkpoint: "roundtrip",
        law: "segments(joinAll(parts)) equals parts",
        expected: expected.roundtrip,
      }),
    ]),
});

oracleProperty({
  id: "quinvaro.join",
  owns: ["src/path/path.ts#join"],
  law: {
    statement:
      "join(directory)(name) skips empty operands and puts one forward slash between two non-empty operands unless directory ends with one.",
    authority: AUTHORITY,
    limits: "Keeps the slashes that the operands already have.",
  },
  histories: {
    arbitrary: record({ directory: parentPathArb, name: emptyOrPathArb }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => {
    if (plan.directory.length === EMPTY_LENGTH) {
      return plan.name;
    }
    if (plan.name.length === EMPTY_LENGTH) {
      return plan.directory;
    }
    if (Str.endsWith(SLASH)(plan.directory)) {
      return `${plan.directory}${plan.name}`;
    }
    return `${plan.directory}${SLASH}${plan.name}`;
  },
  driver: (plan, observe) => {
    observe("result", join(plan.directory)(plan.name));
  },
  check: (_plan, observations, expected) =>
    checkField({ observations, checkpoint: "result", law: "join omits empty operands", expected }),
});

oracleProperty({
  id: "quinvaro.parent-and-ancestors",
  owns: ["src/path/path.ts#parent", "src/path/path.ts#ancestors"],
  law: {
    statement:
      "ancestors returns every directory that holds path from the nearest to the farthest, '/' for an absolute path, and ends in the empty string; parent is the first of them. Slashes at the end of path do not count.",
    authority: AUTHORITY,
    limits: "Does not resolve '.' and '..' segments.",
  },
  histories: {
    arbitrary: record({ path: parentPathArb }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => ({
    parent: ancestorsSpec(plan.path).at(NEAREST_INDEX),
    ancestors: ancestorsSpec(plan.path),
  }),
  driver: (plan, observe) => {
    observe("parent", parent(plan.path));
    observe("ancestors", [...ancestors(plan.path)]);
  },
  check: (_plan, observations, expected) =>
    combineVerdicts([
      checkField({
        observations,
        checkpoint: "parent",
        law: "parent drops final segment",
        expected: expected.parent,
      }),
      checkField({
        observations,
        checkpoint: "ancestors",
        law: "ancestors lists descending prefixes",
        expected: expected.ancestors,
      }),
    ]),
});

oracleProperty({
  id: "quinvaro.base-name",
  owns: ["src/path/path.ts#baseName"],
  law: {
    statement:
      "baseName ignores trailing slashes and returns the last non-empty slash-delimited segment, or empty string when none exists.",
    authority: AUTHORITY,
    limits: "Operates purely on forward-slash-delimited strings.",
  },
  histories: {
    arbitrary: record({ path: baseNamePathArb }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => baseNameSpec(plan.path),
  driver: (plan, observe) => {
    observe("result", baseName(plan.path));
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "result",
      law: "baseName returns last non-empty segment",
      expected,
    }),
});

const extensionSpec = (input: string): readonly string[] => {
  const name = baseNameSpec(input);
  if (name === "..") {
    return [];
  }
  let dot = name.length - STEP;
  while (dot > START && charAt(name, dot) !== ".") {
    dot -= STEP;
  }
  if (dot > START) {
    return [Str.slice(dot)(name)];
  }
  return [];
};

oracleProperty({
  id: "quinvaro.extension-of",
  owns: ["src/path/path.ts#extensionOf"],
  law: {
    statement:
      "extensionOf returns the last dot and what follows it in the base name, and an empty string when the base name is .. or has no dot after its first character.",
    authority: AUTHORITY,
    limits: "Evaluated on slash-separated ASCII paths whose segments may contain dots.",
  },
  histories: {
    arbitrary: record({ path: baseNamePathArb }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => ({ result: extensionSpec(plan.path) }),
  driver: (plan, observe) => {
    observe("result", Option.toArray(extensionOf(plan.path)));
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "result",
      law: "extensionOf takes the base name's extension",
      expected: expected.result,
    }),
});
