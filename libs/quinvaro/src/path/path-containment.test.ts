import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Option, String as Str, pipe } from "effect";
import { array, boolean, constant, constantFrom, oneof, record } from "fast-check";

import { afterPrefix, below, isInside, isWithin, relativeTo, stem, withinAny } from "./path.ts";

/** @hime5 quinvaro.test.path-containment.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.path-containment.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 quinvaro.test.path-containment.start */
const START = 0;

/** @hime5 quinvaro.test.path-containment.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.path-containment.min-length */
const MIN_LENGTH = 1;

/** @hime5 quinvaro.test.path-containment.root-length */
const ROOT_LENGTH = 1;

/** @hime5 quinvaro.test.path-containment.step */
const STEP = 1;

/** @hime5 quinvaro.test.path-containment.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.path-containment.slash */
const SLASH = "/";

/** @hime5 quinvaro.test.path-containment.backslash */
const BACKSLASH = "\\";

/** @hime5 quinvaro.test.path-containment.dot */
const DOT = ".";

/** @hime5 quinvaro.test.path-containment.max-parts */
const MAX_PARTS = 6;

/** @hime5 quinvaro.test.path-containment.max-mixed-length */
const MAX_MIXED_LENGTH = 12;

/** @hime5 quinvaro.test.path-containment.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2281 Section 4";

/** @hime5 quinvaro.test.path-containment.encoded-option */
type EncodedOption = { readonly some: true; readonly value: string } | { readonly some: false };

/** @hime5 quinvaro.test.path-containment.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 quinvaro.test.path-containment.prefix-plan */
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

/** @hime5 quinvaro.test.path-containment.segment-chars */
const SEGMENT_CHARS: readonly string[] = ["a", "b", "c", "0", "1", "-", "_", "."];

/** @hime5 quinvaro.test.path-containment.segment-arb */
const segmentArb = array(constantFrom(...SEGMENT_CHARS), {
  minLength: EMPTY_LENGTH,
  maxLength: MAX_PARTS,
}).map((chars) => Arr.join(chars, ""));

/** @hime5 quinvaro.test.path-containment.path-arb */
const pathArb = array(segmentArb, { minLength: MIN_LENGTH, maxLength: MAX_PARTS }).map((parts) =>
  Arr.join(parts, SLASH),
);

/** @hime5 quinvaro.test.path-containment.dir-arb */
const dirArb = oneof(
  constant(""),
  constant(DOT),
  constant(SLASH),
  pathArb,
  pathArb.map((path) => `${path}${SLASH}`),
);

/** @hime5 quinvaro.test.path-containment.whole-trees */
const WHOLE_TREES: readonly string[] = ["", DOT];

/** @hime5 quinvaro.test.path-containment.mixed-sep-chars */
const MIXED_SEP_CHARS: readonly string[] = ["a", "b", "0", ".", SLASH, BACKSLASH];

/** @hime5 quinvaro.test.path-containment.mixed-sep-arb */
const mixedSepArb = array(constantFrom(...MIXED_SEP_CHARS), {
  minLength: EMPTY_LENGTH,
  maxLength: MAX_MIXED_LENGTH,
}).map((chars) => Arr.join(chars, ""));

/** @hime5 quinvaro.test.path-containment.root-arb */
const rootArb = oneof(constant(""), constant(SLASH), mixedSepArb);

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

const cleaned = (path: string): string => {
  let end = path.length;
  while (end > ROOT_LENGTH && Str.slice(end - STEP, end)(path) === SLASH) {
    end -= STEP;
  }
  return Str.slice(START, end)(path);
};

const namesOf = (path: string): readonly string[] => {
  if (path === SLASH) {
    return [""];
  }
  return Str.split(path, SLASH);
};

const isInsideSpec = (directory: string, candidate: string): boolean => {
  const base = cleaned(directory);
  const path = cleaned(candidate);
  if (Arr.contains(WHOLE_TREES, base)) {
    return path !== base;
  }
  const outer = namesOf(base);
  const inner = namesOf(path);
  return (
    inner.length > outer.length &&
    Arr.join(Arr.take(inner, outer.length), SLASH) === Arr.join(outer, SLASH)
  );
};

const isWithinSpec = (directory: string, candidate: string): boolean =>
  cleaned(directory) === cleaned(candidate) || isInsideSpec(directory, candidate);

const belowSpec = (directory: string, candidate: string): EncodedOption => {
  if (!isInsideSpec(directory, candidate)) {
    return { some: false };
  }
  const base = cleaned(directory);
  if (Arr.contains(WHOLE_TREES, base)) {
    return { some: true, value: candidate };
  }
  const names = Arr.drop(Str.split(candidate, SLASH), namesOf(base).length);
  return { some: true, value: Arr.join(names, SLASH) };
};

oracleProperty({
  id: "quinvaro.stem",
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
        onSome: (dotIndex) => Str.slice(START, dotIndex)(plan.name),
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
  id: "quinvaro.after-prefix",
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
      Str.slice(START, plan.prefix.length)(text) === plan.prefix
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
  id: "quinvaro.is-within-and-is-inside",
  owns: ["src/path/path.ts#isWithin", "src/path/path.ts#isInside"],
  law: {
    statement:
      "isInside(dir)(path) holds iff path has the names of dir followed by at least one more, where '' and '.' hold every other path and '/' holds every absolute one; isWithin(dir)(path) also holds for dir itself. Slashes at the end of either do not count.",
    authority: AUTHORITY,
    limits: "Does not resolve '.' and '..' segments.",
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
    return {
      within: isWithinSpec(plan.directory, candidate),
      inside: isInsideSpec(plan.directory, candidate),
    };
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
  id: "quinvaro.within-any",
  owns: ["src/path/path.ts#withinAny"],
  law: {
    statement:
      "withinAny is true when the path is within at least one of the directories, as isWithin decides.",
    authority: AUTHORITY,
    limits: "Evaluated on up to 3 directories.",
  },
  histories: {
    arbitrary: record({
      directory: dirArb,
      others: array(dirArb, { maxLength: 2 }),
      tail: pathArb,
      mode: constantFrom("same", "child", "sibling", "other"),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => {
    const candidate = candidateForMode(plan.directory, plan.tail, plan.mode);
    return pipe(
      [...plan.others, plan.directory],
      Arr.some((directory) => isWithinSpec(directory, candidate)),
    );
  },
  driver: (plan, observe) => {
    const candidate = candidateForMode(plan.directory, plan.tail, plan.mode);
    observe("result", withinAny([...plan.others, plan.directory])(candidate));
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "result",
      law: "withinAny holds for any one of the directories",
      expected,
    }),
});

oracleProperty({
  id: "quinvaro.below-and-relative-to",
  owns: ["src/path/path.ts#below", "src/path/path.ts#relativeTo"],
  law: {
    statement:
      "below(dir)(path) returns what follows dir and its slash in path when isInside(dir)(path) holds, and None otherwise; relativeTo(root)(file) normalizes backslashes before applying below.",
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
