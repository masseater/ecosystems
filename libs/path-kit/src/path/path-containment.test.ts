import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Option, String as Str, pipe } from "effect";
import { array, boolean, constant, constantFrom, oneof, record } from "fast-check";

import { afterPrefix, below, isInside, isWithin, relativeTo, stem } from "./path.ts";

/** @hime5 path-kit.test.path-containment.runs */
const RUNS = 100;

/** @hime5 path-kit.test.path-containment.zero */
const ZERO = 0;

/** @hime5 path-kit.test.path-containment.one */
const ONE = 1;

/** @hime5 path-kit.test.path-containment.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 path-kit.test.path-containment.slash */
const SLASH = "/";

/** @hime5 path-kit.test.path-containment.backslash */
const BACKSLASH = "\\";

/** @hime5 path-kit.test.path-containment.dot */
const DOT = ".";

/** @hime5 path-kit.test.path-containment.max-parts */
const MAX_PARTS = 6;

/** @hime5 path-kit.test.path-containment.max-mixed-length */
const MAX_MIXED_LENGTH = 12;

/** @hime5 path-kit.test.path-containment.authority */
const AUTHORITY = "libs/path-kit/AGENTS.md and masseater/masseater.dev#2281 Section 4";

/** @hime5 path-kit.test.path-containment.encoded-option */
type EncodedOption = { readonly some: true; readonly value: string } | { readonly some: false };

/** @hime5 path-kit.test.path-containment.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 path-kit.test.path-containment.prefix-plan */
interface PrefixPlan {
  readonly prefix: string;
  readonly suffix: string;
  readonly other: string;
  readonly prefixed: boolean;
}

const encodeOption = (option: Option.Option<string>): EncodedOption =>
  Option.match(option, {
    onNone: () => ({ some: false }),
    onSome: (value) => ({ some: true, value }),
  });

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

/** @hime5 path-kit.test.path-containment.segment-chars */
const SEGMENT_CHARS: readonly string[] = ["a", "b", "c", "0", "1", "-", "_", "."];

/** @hime5 path-kit.test.path-containment.segment-arb */
const segmentArb = array(constantFrom(...SEGMENT_CHARS), {
  minLength: ZERO,
  maxLength: MAX_PARTS,
}).map((chars) => Arr.join(chars, ""));

/** @hime5 path-kit.test.path-containment.path-arb */
const pathArb = array(segmentArb, { minLength: ONE, maxLength: MAX_PARTS }).map((parts) =>
  Arr.join(parts, SLASH),
);

/** @hime5 path-kit.test.path-containment.dir-arb */
const dirArb = oneof(constant(""), constant(DOT), pathArb);

/** @hime5 path-kit.test.path-containment.mixed-sep-chars */
const MIXED_SEP_CHARS: readonly string[] = ["a", "b", "0", ".", SLASH, BACKSLASH];

/** @hime5 path-kit.test.path-containment.mixed-sep-arb */
const mixedSepArb = array(constantFrom(...MIXED_SEP_CHARS), {
  minLength: ZERO,
  maxLength: MAX_MIXED_LENGTH,
}).map((chars) => Arr.join(chars, ""));

/** @hime5 path-kit.test.path-containment.root-arb */
const rootArb = oneof(constant(""), mixedSepArb);

const replaceBackslashes = (input: string): string => Arr.join(Str.split(input, BACKSLASH), SLASH);

const textForPrefix = ({ prefix, suffix, other, prefixed }: PrefixPlan): string => {
  if (prefixed) {
    return `${prefix}${suffix}`;
  }
  return other;
};

const candidateForMode = (directory: string, tail: string, mode: string): string => {
  if (mode === "same") {
    return directory;
  }
  if (mode === "child") {
    return `${directory}${SLASH}${tail}`;
  }
  if (mode === "sibling") {
    return `${directory}x`;
  }
  return tail;
};

const fileForMode = (root: string, tail: string, mode: string): string => {
  if (mode === "inside-posix") {
    return `${root}${SLASH}${tail}`;
  }
  if (mode === "inside-win") {
    return `${root}${BACKSLASH}${tail}`;
  }
  if (mode === "same") {
    return root;
  }
  return tail;
};

const isWithinSpec = (directory: string, candidate: string): boolean => {
  if (directory.length === ZERO || candidate === directory) {
    return true;
  }
  const prefix = `${directory}${SLASH}`;
  return candidate.length >= prefix.length && Str.slice(ZERO, prefix.length)(candidate) === prefix;
};

const belowSpec = (directory: string, candidate: string): EncodedOption => {
  if (directory.length === ZERO) {
    return { some: true, value: candidate };
  }
  const prefix = `${directory}${SLASH}`;
  if (candidate.length >= prefix.length && Str.slice(ZERO, prefix.length)(candidate) === prefix) {
    return { some: true, value: Str.slice(prefix.length)(candidate) };
  }
  return { some: false };
};

oracleProperty({
  id: "path-kit.stem",
  owns: ["src/path/path.ts#stem"],
  law: {
    statement:
      "stem returns the substring before the first dot, or the whole name when no dot is present.",
    authority: AUTHORITY,
    limits: "Treats a leading dot as the first dot, returning empty string for dot-prefixed names.",
  },
  histories: { arbitrary: record({ name: segmentArb }), runs: RUNS, fixedSeeds: FIXED_SEEDS },
  model: (plan) =>
    pipe(
      plan.name,
      Str.indexOf(DOT),
      Option.match({
        onNone: () => plan.name,
        onSome: (dotIndex) => Str.slice(ZERO, dotIndex)(plan.name),
      }),
    ),
  driver: (plan, observe) => {
    observe("result", stem(plan.name));
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "result",
      law: "stem keeps prefix before first dot",
      expected,
    }),
});

oracleProperty({
  id: "path-kit.after-prefix",
  owns: ["src/path/path.ts#afterPrefix"],
  law: {
    statement:
      "afterPrefix(prefix)(text) returns Some(rest) if and only if prefix + rest === text, and None otherwise.",
    authority: AUTHORITY,
    limits: "Exact UTF-16 prefix match with no separator normalization.",
  },
  histories: {
    arbitrary: record({
      prefix: pathArb,
      suffix: pathArb,
      other: pathArb,
      prefixed: boolean(),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => {
    const text = textForPrefix(plan);
    if (
      text.length >= plan.prefix.length &&
      Str.slice(ZERO, plan.prefix.length)(text) === plan.prefix
    ) {
      return { some: true, value: Str.slice(plan.prefix.length)(text) };
    }
    return { some: false };
  },
  driver: (plan, observe) => {
    const text = textForPrefix(plan);
    observe("result", encodeOption(afterPrefix(plan.prefix)(text)));
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "result",
      law: "afterPrefix strips matching prefix",
      expected,
    }),
});

oracleProperty({
  id: "path-kit.is-within-and-is-inside",
  owns: ["src/path/path.ts#isWithin", "src/path/path.ts#isInside"],
  law: {
    statement:
      "isWithin(dir)(path) holds iff dir is empty, path equals dir, or path starts with dir + '/'; isInside(dir)(path) holds iff path differs from dir and either dir is '.' or isWithin(dir)(path).",
    authority: AUTHORITY,
    limits: "Does not resolve '..' segments or trailing slashes in directory.",
  },
  histories: {
    arbitrary: record({
      directory: dirArb,
      tail: pathArb,
      mode: constantFrom("same", "child", "sibling", "other"),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => {
    const candidate = candidateForMode(plan.directory, plan.tail, plan.mode);
    const within = isWithinSpec(plan.directory, candidate);
    const inside = candidate !== plan.directory && (plan.directory === DOT || within);
    return { within, inside };
  },
  driver: (plan, observe) => {
    const candidate = candidateForMode(plan.directory, plan.tail, plan.mode);
    observe("within", isWithin(plan.directory)(candidate));
    observe("inside", isInside(plan.directory)(candidate));
  },
  check: (_plan, observations, expected) =>
    combineVerdicts([
      checkField({
        observations,
        checkpoint: "within",
        law: "isWithin segment boundary containment",
        expected: expected.within,
      }),
      checkField({
        observations,
        checkpoint: "inside",
        law: "isInside strict containment with dot root",
        expected: expected.inside,
      }),
    ]),
});

oracleProperty({
  id: "path-kit.below-and-relative-to",
  owns: ["src/path/path.ts#below", "src/path/path.ts#relativeTo"],
  law: {
    statement:
      "below(dir)(path) returns Some(path) for empty dir, Some(rest) when path starts with dir + '/', and None otherwise; relativeTo(root)(file) normalizes backslashes before applying below.",
    authority: AUTHORITY,
    limits:
      "Requires exact prefix match after backslash-to-slash conversion; does not compute '..' paths.",
  },
  histories: {
    arbitrary: record({
      root: rootArb,
      tail: mixedSepArb,
      mode: constantFrom("inside-posix", "inside-win", "same", "outside"),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => {
    const file = fileForMode(plan.root, plan.tail, plan.mode);
    return {
      below: belowSpec(plan.root, file),
      relativeTo: belowSpec(replaceBackslashes(plan.root), replaceBackslashes(file)),
    };
  },
  driver: (plan, observe) => {
    const file = fileForMode(plan.root, plan.tail, plan.mode);
    observe("below", encodeOption(below(plan.root)(file)));
    observe("relativeTo", encodeOption(relativeTo(plan.root)(file)));
  },
  check: (_plan, observations, expected) =>
    combineVerdicts([
      checkField({
        observations,
        checkpoint: "below",
        law: "below extracts relative subpath",
        expected: expected.below,
      }),
      checkField({
        observations,
        checkpoint: "relativeTo",
        law: "relativeTo normalizes backslashes then applies below",
        expected: expected.relativeTo,
      }),
    ]),
});
