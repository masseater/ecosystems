import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Option, String as Str } from "effect";
import { array, boolean, constantFrom, oneof, record } from "fast-check";

import {
  afterFirstSegment,
  decodedSegment,
  hasExtension,
  includesAny,
  isRelativeSpecifier,
  isTestFile,
  startsWithAny,
  trimSlashes,
  withoutExtension,
  withoutPrefix,
  withoutSuffix,
} from "./path.ts";

/** @hime5 quinvaro.test.path-helpers.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.path-helpers.start */
const START = 0;

/** @hime5 quinvaro.test.path-helpers.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 quinvaro.test.path-helpers.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.path-helpers.step */
const STEP = 1;

/** @hime5 quinvaro.test.path-helpers.leading-dot-length */
const LEADING_DOT_LENGTH = 1;

/** @hime5 quinvaro.test.path-helpers.leading-segments */
const LEADING_SEGMENTS = 1;

/** @hime5 quinvaro.test.path-helpers.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.path-helpers.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.path-helpers.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.path-helpers.same-prefix-length */
const SAME_PREFIX_LENGTH = 2;

/** @hime5 quinvaro.test.path-helpers.parent-prefix-length */
const PARENT_PREFIX_LENGTH = 3;

/** @hime5 quinvaro.test.path-helpers.parts */
const PARTS: readonly string[] = [
  "a",
  "b.ts",
  ".",
  "..",
  "",
  "a.test.ts",
  "b.test.tsx",
  "c.test.mts",
  "d.test.cts",
  "e.test.js",
  "f.test.jsx",
  "g.test.mjs",
  "h.test.cjs",
  ".env",
  "c.d.md",
];

/** @hime5 quinvaro.test.path-helpers.slash */
const SLASH = "/";

/** @hime5 quinvaro.test.path-helpers.affixes */
const AFFIXES: readonly string[] = ["", "a", "./", "/", ".md", "b.ts"];

/** @hime5 quinvaro.test.path-helpers.extensions */
const EXTENSIONS: readonly string[] = [".ts", ".md", ".d"];

/** @hime5 quinvaro.test.path-helpers.test-suffixes */
const TEST_SUFFIXES: readonly string[] = [
  ".test.ts",
  ".test.tsx",
  ".test.mts",
  ".test.cts",
  ".test.js",
  ".test.jsx",
  ".test.mjs",
  ".test.cjs",
];

/** @hime5 quinvaro.test.path-helpers.specifiers */
const SPECIFIERS: readonly string[] = [
  ".",
  "..",
  "./a",
  "../a",
  ".a",
  "a/./b",
  "#/a",
  "/a",
  "...",
  "a",
];

/** @hime5 quinvaro.test.path-helpers.path-arb */
const pathArb = array(constantFrom(...PARTS, SLASH), { maxLength: 6 }).map((parts) =>
  Arr.join(parts, ""),
);

/** @hime5 quinvaro.test.path-helpers.segment-path-arb */
const segmentPathArb = array(constantFrom(...PARTS), { minLength: 1, maxLength: 4 }).map((parts) =>
  Arr.join(parts, SLASH),
);

/** @hime5 quinvaro.test.path-helpers.affix-plan */
interface AffixPlan {
  readonly text: string;
  readonly affix: string;
}

/** @hime5 quinvaro.test.path-helpers.affixed */
interface Affixed {
  readonly prefix: string;
  readonly suffix: string;
  readonly starts: boolean;
  readonly includes: boolean;
}

const affixSpec = ({ text, affix }: AffixPlan): Affixed => {
  const head = Str.slice(START, affix.length)(text);
  const tail = Str.slice(text.length - affix.length)(text);
  let prefix = text;
  let suffix = text;
  if (head === affix) {
    prefix = Str.slice(affix.length)(text);
  }
  if (affix.length === EMPTY_LENGTH || tail === affix) {
    suffix = Str.slice(START, text.length - affix.length)(text);
  }
  return { prefix, suffix, starts: head === affix, includes: Str.includes(affix)(text) };
};

/** @hime5 quinvaro.test.path-helpers.trim-plan */
interface TrimPlan {
  readonly path: string;
  readonly leading: boolean;
  readonly trailing: boolean;
}

const trimSpec = ({ path, leading, trailing }: TrimPlan): string => {
  let chars = Arr.fromIterable(path);
  if (leading) {
    chars = Arr.dropWhile(chars, (char) => char === SLASH);
  }
  if (trailing) {
    chars = Arr.reverse(Arr.dropWhile(Arr.reverse(chars), (char) => char === SLASH));
  }
  return Arr.join(chars, "");
};

const nameOf = (path: string): string => {
  const names = Arr.filter(Str.split(path, SLASH), Str.isNonEmpty);
  return names[names.length - STEP] ?? "";
};

/** @hime5 quinvaro.test.path-helpers.extension-reading */
interface ExtensionReading {
  readonly without: string;
  readonly has: boolean;
}

const extensionSpec = (path: string): ExtensionReading => {
  const name = nameOf(path);
  let last = START;
  for (let index = LEADING_DOT_LENGTH; index < name.length; index += STEP) {
    if (Str.slice(index, index + STEP)(name) === ".") {
      last = index;
    }
  }
  if (last === START || name === "..") {
    return { without: path, has: false };
  }
  const extension = Str.slice(last)(name);
  const start = Str.lastIndexOf(name)(path).pipe(Option.getOrElse(() => START));
  return {
    without: `${Str.slice(START, start + last)(path)}${Str.slice(start + name.length)(path)}`,
    has: Arr.contains(EXTENSIONS, extension),
  };
};

const firstDropped = (path: string): string =>
  Arr.join(Arr.drop(Str.split(path, SLASH), LEADING_SEGMENTS), SLASH);

const testFileSpec = (path: string): boolean => {
  for (const suffix of TEST_SUFFIXES) {
    if (path.length >= suffix.length && Str.slice(path.length - suffix.length)(path) === suffix) {
      return true;
    }
  }
  return false;
};

const relativeSpec = (specifier: string): boolean =>
  specifier === "." ||
  specifier === ".." ||
  Str.slice(START, SAME_PREFIX_LENGTH)(specifier) === "./" ||
  Str.slice(START, PARENT_PREFIX_LENGTH)(specifier) === "../";

/** @hime5 quinvaro.test.path-helpers.encoded-segment-parts */
const ENCODED_SEGMENT_PARTS: readonly string[] = [
  "a",
  "%2F",
  "%252F",
  "%25252F",
  "%20",
  "%",
  "%2",
  "%GG",
  "日",
  "%E6%97%A5",
];

/** @hime5 quinvaro.test.path-helpers.decoded-segments */
const DECODED_SEGMENTS: readonly string[] = ["%2F", "%25252F", "100%"];

/** @hime5 quinvaro.test.path-helpers.encoded-segment-arb */
const encodedSegmentArb = oneof(
  constantFrom(...DECODED_SEGMENTS),
  array(constantFrom(...ENCODED_SEGMENT_PARTS), {
    maxLength: 4,
  }).map((parts) => Arr.join(parts, "")),
);

const decodedSpec = (segment: string): string => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

oracleProperty({
  id: "quinvaro.decoded-segment",
  owns: ["src/path/path.ts#decodedSegment"],
  law: {
    statement:
      "decodedSegment percent-decodes its input once, and returns the input unchanged when it holds malformed percent-encoding.",
    authority: AUTHORITY,
    limits: "Evaluated on short segments built from percent-encoded and malformed tokens.",
  },
  histories: {
    arbitrary: record({ segment: encodedSegmentArb }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
    fixed: [
      { name: "encoded slash", history: { segment: "%2F" } },
      { name: "double encoded slash", history: { segment: "%25252F" } },
      { name: "malformed percent", history: { segment: "100%" } },
    ],
  },
  model: (plan) => decodedSpec(plan.segment),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, decodedSegment(plan.segment));
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "decodedSegment decodes once",
      observedResult(observations),
      expected,
    ) ?? pass,
});

oracleProperty({
  id: "quinvaro.affixes",
  owns: [
    "src/path/path.ts#withoutPrefix",
    "src/path/path.ts#withoutSuffix",
    "src/path/path.ts#startsWithAny",
    "src/path/path.ts#includesAny",
  ],
  law: {
    statement:
      "withoutPrefix and withoutSuffix remove the affix only where the text starts or ends with it, startsWithAny and includesAny tell whether it starts with or contains one of the given strings.",
    authority: AUTHORITY,
    limits: "Evaluated on short paths built from a few segments and a fixed list of affixes.",
  },
  histories: {
    arbitrary: record({ text: pathArb, affix: constantFrom(...AFFIXES) }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => affixSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, {
      prefix: withoutPrefix(plan.affix)(plan.text),
      suffix: withoutSuffix(plan.affix)(plan.text),
      starts: startsWithAny([plan.affix])(plan.text),
      includes: includesAny([plan.affix])(plan.text),
    });
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "affix helpers", observedResult(observations), expected) ?? pass,
});

oracleProperty({
  id: "quinvaro.trim-slashes",
  owns: ["src/path/path.ts#trimSlashes"],
  law: {
    statement:
      "trimSlashes removes every leading slash when leading is set and every trailing slash when trailing is set, and nothing else.",
    authority: AUTHORITY,
    limits: "Evaluated on short paths with runs of slashes.",
  },
  histories: {
    arbitrary: record({ path: pathArb, leading: boolean(), trailing: boolean() }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => trimSpec(plan),
  driver: (plan, observe) => {
    const trim = trimSlashes({ leading: plan.leading, trailing: plan.trailing });
    observe(RESULT_CHECKPOINT, trim(plan.path));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "trimSlashes", observedResult(observations), expected) ?? pass,
});

oracleProperty({
  id: "quinvaro.extensions",
  owns: ["src/path/path.ts#withoutExtension", "src/path/path.ts#hasExtension"],
  law: {
    statement:
      "withoutExtension removes the extension of the base name and hasExtension tells whether that extension is one of the given ones; a name whose only dot is its first character has no extension.",
    authority: AUTHORITY,
    limits: "Evaluated on short paths with dotted names and a fixed list of extensions.",
  },
  histories: {
    arbitrary: pathArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => extensionSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, {
      without: withoutExtension(plan),
      has: hasExtension(EXTENSIONS)(plan),
    });
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "extension helpers", observedResult(observations), expected) ?? pass,
});

oracleProperty({
  id: "quinvaro.after-first-segment",
  owns: ["src/path/path.ts#afterFirstSegment"],
  law: {
    statement:
      "afterFirstSegment drops the first slash-separated segment and joins the rest with slashes.",
    authority: AUTHORITY,
    limits: "Evaluated on short slash-separated paths.",
  },
  histories: {
    arbitrary: segmentPathArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => firstDropped(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, afterFirstSegment(plan));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "afterFirstSegment", observedResult(observations), expected) ?? pass,
});

oracleProperty({
  id: "quinvaro.is-test-file",
  owns: ["src/path/path.ts#isTestFile"],
  law: {
    statement: "isTestFile is true when the path ends with one of the default test suffixes.",
    authority: AUTHORITY,
    limits: "Evaluated on short paths that include names ending in .test.ts.",
  },
  histories: {
    arbitrary: pathArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => testFileSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, isTestFile(plan));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "isTestFile", observedResult(observations), expected) ?? pass,
});

oracleProperty({
  id: "quinvaro.is-relative-specifier",
  owns: ["src/path/path.ts#isRelativeSpecifier"],
  law: {
    statement:
      "isRelativeSpecifier is true for . and .. and for specifiers that start with ./ or ../.",
    authority: AUTHORITY,
    limits: "Evaluated on a fixed list of relative, absolute, bare and subpath-import specifiers.",
  },
  histories: {
    arbitrary: constantFrom(...SPECIFIERS),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => relativeSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, isRelativeSpecifier(plan));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "isRelativeSpecifier", observedResult(observations), expected) ??
    pass,
});
