import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Option, String as Str } from "effect";
import { array, boolean, constantFrom, record } from "fast-check";

import {
  afterFirstSegment,
  hasExtension,
  includesAny,
  isRelativeSpecifier,
  isTestFile,
  startsWithAny,
  trimSlashes,
  withinAny,
  withoutExtension,
  withoutPrefix,
  withoutSuffix,
} from "./path.ts";

/** @hime5 quinvaro.test.path-helpers.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.path-helpers.zero */
const ZERO = 0;

/** @hime5 quinvaro.test.path-helpers.one */
const ONE = 1;

/** @hime5 quinvaro.test.path-helpers.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 quinvaro.test.path-helpers.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.path-helpers.result */
const RESULT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT };
};

/** @hime5 quinvaro.test.path-helpers.two */
const TWO = 2;

/** @hime5 quinvaro.test.path-helpers.three */
const THREE = 3;

/** @hime5 quinvaro.test.path-helpers.parts */
const PARTS: readonly string[] = ["a", "b.ts", ".", "..", "", "x.test.ts", ".env", "c.d.md"];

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
  const head = Str.slice(ZERO, affix.length)(text);
  const tail = Str.slice(text.length - affix.length)(text);
  let prefix = text;
  let suffix = text;
  if (head === affix) {
    prefix = Str.slice(affix.length)(text);
  }
  if (affix.length === ZERO || tail === affix) {
    suffix = Str.slice(ZERO, text.length - affix.length)(text);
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
  return names[names.length - ONE] ?? "";
};

/** @hime5 quinvaro.test.path-helpers.extension-reading */
interface ExtensionReading {
  readonly without: string;
  readonly has: boolean;
}

const extensionSpec = (path: string): ExtensionReading => {
  const name = nameOf(path);
  let last = ZERO;
  for (let index = ONE; index < name.length; index += ONE) {
    if (Str.slice(index, index + ONE)(name) === ".") {
      last = index;
    }
  }
  if (last === ZERO || name === "..") {
    return { without: path, has: false };
  }
  const extension = Str.slice(last)(name);
  const start = Str.lastIndexOf(name)(path).pipe(Option.getOrElse(() => ZERO));
  return {
    without: `${Str.slice(ZERO, start + last)(path)}${Str.slice(start + name.length)(path)}`,
    has: Arr.contains(EXTENSIONS, extension),
  };
};

/** @hime5 quinvaro.test.path-helpers.within-plan */
interface WithinPlan {
  readonly path: string;
  readonly directories: readonly string[];
}

/** @hime5 quinvaro.test.path-helpers.whole-trees */
const WHOLE_TREES: readonly string[] = ["", "."];

const withEnd = (path: string): string => {
  let end = path.length;
  while (end > ZERO && Str.endsWith(SLASH)(Str.slice(ZERO, end)(path))) {
    end -= ONE;
  }
  return `${Str.slice(ZERO, end)(path)}${SLASH}`;
};

const isWithinSpec = (path: string, directory: string): boolean =>
  Arr.contains(WHOLE_TREES, directory) ||
  (Str.isNonEmpty(path) && Str.startsWith(withEnd(directory))(withEnd(path)));

const withinSpec = ({ path, directories }: WithinPlan): boolean => {
  for (const directory of directories) {
    if (isWithinSpec(path, directory)) {
      return true;
    }
  }
  return false;
};

const firstDropped = (path: string): string =>
  Arr.join(Arr.drop(Str.split(path, SLASH), ONE), SLASH);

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
  Str.slice(ZERO, TWO)(specifier) === "./" ||
  Str.slice(ZERO, THREE)(specifier) === "../";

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
    observe(RESULT, {
      prefix: withoutPrefix(plan.affix)(plan.text),
      suffix: withoutSuffix(plan.affix)(plan.text),
      starts: startsWithAny([plan.affix])(plan.text),
      includes: includesAny([plan.affix])(plan.text),
    });
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "affix helpers", observedResult(observations), expected) ?? pass,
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
    observe(RESULT, trim(plan.path));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "trimSlashes", observedResult(observations), expected) ?? pass,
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
    observe(RESULT, { without: withoutExtension(plan), has: hasExtension(EXTENSIONS)(plan) });
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "extension helpers", observedResult(observations), expected) ?? pass,
});

oracleProperty({
  id: "quinvaro.within-any",
  owns: ["src/path/path.ts#withinAny"],
  law: {
    statement:
      "withinAny is true when the path is within at least one of the directories, as isWithin decides.",
    authority: AUTHORITY,
    limits: "Evaluated on short slash-separated paths and up to 3 directories built the same way.",
  },
  histories: {
    arbitrary: record({
      path: segmentPathArb,
      directories: array(segmentPathArb, { maxLength: 3 }),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => withinSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT, withinAny(plan.directories)(plan.path));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "withinAny", observedResult(observations), expected) ?? pass,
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
    observe(RESULT, afterFirstSegment(plan));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "afterFirstSegment", observedResult(observations), expected) ?? pass,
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
    observe(RESULT, isTestFile(plan));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "isTestFile", observedResult(observations), expected) ?? pass,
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
    observe(RESULT, isRelativeSpecifier(plan));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "isRelativeSpecifier", observedResult(observations), expected) ?? pass,
});
