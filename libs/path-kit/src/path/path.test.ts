import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Option, String as Str, pipe } from "effect";
import { array, constant, constantFrom, oneof, record } from "fast-check";

import { ancestors, baseName, join, joinAll, parent, segments, toPosix } from "./path.ts";

/** @hime5 path-kit.test.path.runs */
const RUNS = 100;

/** @hime5 path-kit.test.path.zero */
const ZERO = 0;

/** @hime5 path-kit.test.path.one */
const ONE = 1;

/** @hime5 path-kit.test.path.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 path-kit.test.path.slash */
const SLASH = "/";

/** @hime5 path-kit.test.path.backslash */
const BACKSLASH = "\\";

/** @hime5 path-kit.test.path.max-parts */
const MAX_PARTS = 6;

/** @hime5 path-kit.test.path.max-mixed-length */
const MAX_MIXED_LENGTH = 12;

/** @hime5 path-kit.test.path.authority */
const AUTHORITY = "libs/path-kit/AGENTS.md and masseater/masseater.dev#2281 Section 4";

/** @hime5 path-kit.test.path.field-check */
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

/** @hime5 path-kit.test.path.segment-chars */
const SEGMENT_CHARS: readonly string[] = ["a", "b", "c", "0", "1", "-", "_", "."];

/** @hime5 path-kit.test.path.segment-arb */
const segmentArb = array(constantFrom(...SEGMENT_CHARS), {
  minLength: ZERO,
  maxLength: MAX_PARTS,
}).map((chars) => Arr.join(chars, ""));

/** @hime5 path-kit.test.path.path-arb */
const pathArb = array(segmentArb, { minLength: ONE, maxLength: MAX_PARTS }).map((parts) =>
  Arr.join(parts, SLASH),
);

/** @hime5 path-kit.test.path.empty-or-path-arb */
const emptyOrPathArb = oneof(constant(""), pathArb);

/** @hime5 path-kit.test.path.parent-path-arb */
const parentPathArb = oneof(constant(""), constant(SLASH), pathArb);

/** @hime5 path-kit.test.path.trailing-slash-path-arb */
const trailingSlashPathArb = pathArb.map((value) => `${value}${SLASH}`);

/** @hime5 path-kit.test.path.base-name-path-arb */
const baseNamePathArb = oneof(constant(""), constant("///"), trailingSlashPathArb, pathArb);

/** @hime5 path-kit.test.path.mixed-sep-chars */
const MIXED_SEP_CHARS: readonly string[] = ["a", "b", "0", ".", SLASH, BACKSLASH];

/** @hime5 path-kit.test.path.mixed-sep-arb */
const mixedSepArb = array(constantFrom(...MIXED_SEP_CHARS), {
  minLength: ZERO,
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
  for (let index = ZERO; index < input.length; index += ONE) {
    if (charAt(input, index) === SLASH) {
      indices.push(index);
    }
  }
  return indices;
};

const parentSpec = (input: string): string =>
  pipe(
    input,
    Str.lastIndexOf(SLASH),
    Option.match({
      onNone: () => "",
      onSome: (lastSlash) => Str.slice(ZERO, lastSlash)(input),
    }),
  );

const ancestorsSpec = (input: string): readonly string[] => {
  const prefixes = pipe(
    slashIndices(input),
    Arr.reverse,
    Arr.map((index) => Str.slice(ZERO, index)(input)),
  );
  return [...prefixes, ""];
};

const baseNameSpec = (input: string): string => {
  let end = input.length;
  while (end > ZERO && charAt(input, end - ONE) === SLASH) {
    end -= ONE;
  }
  let start = end;
  while (start > ZERO && charAt(input, start - ONE) !== SLASH) {
    start -= ONE;
  }
  return Str.slice(start, end)(input);
};

oracleProperty({
  id: "path-kit.to-posix",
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
  id: "path-kit.segments-and-join-all",
  owns: ["src/path/path.ts#segments", "src/path/path.ts#joinAll"],
  law: {
    statement:
      "joinAll and segments are exact inverses between non-empty arrays of slash-free segments and slash-separated path strings.",
    authority: AUTHORITY,
    limits: "Generated segments contain no forward slash characters.",
  },
  histories: {
    arbitrary: record({
      parts: array(segmentArb, { minLength: ONE, maxLength: MAX_PARTS }),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => {
    let joined = "";
    for (const [index, part] of plan.parts.entries()) {
      if (index > ZERO) {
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
  id: "path-kit.join",
  owns: ["src/path/path.ts#join"],
  law: {
    statement:
      "join(directory)(name) skips empty operands and joins two non-empty operands with a single forward slash.",
    authority: AUTHORITY,
    limits: "Does not strip leading or trailing slashes already present inside non-empty operands.",
  },
  histories: {
    arbitrary: record({ directory: emptyOrPathArb, name: emptyOrPathArb }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => {
    if (plan.directory.length === ZERO) {
      return plan.name;
    }
    if (plan.name.length === ZERO) {
      return plan.directory;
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
  id: "path-kit.parent-and-ancestors",
  owns: ["src/path/path.ts#parent", "src/path/path.ts#ancestors"],
  law: {
    statement:
      "parent drops the final slash and trailing segment (yielding empty string when no slash exists), and ancestors returns every strict slash-prefix from right to left ending in empty string.",
    authority: AUTHORITY,
    limits: "Operates on raw slash-separated strings without path normalization.",
  },
  histories: {
    arbitrary: record({ path: parentPathArb }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => ({
    parent: parentSpec(plan.path),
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
  id: "path-kit.base-name",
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
