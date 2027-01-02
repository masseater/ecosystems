import { expect, test } from "vite-plus/test";

import { formatValues, isSubsetOf, sameValues, valueKey } from "./values.ts";

/** @hime5 repo-kit.test.values.sample-number */
const SAMPLE_NUMBER = 1;

/** @hime5 repo-kit.test.values.other-number */
const OTHER_NUMBER = 2;

test("reads one key per value kind and formats values", () => {
  const keys = {
    text: valueKey("1"),
    number: valueKey(SAMPLE_NUMBER),
    notANumber: valueKey(Number.NaN),
  };

  expect({
    keys,
    formatted: formatValues(["alpha", SAMPLE_NUMBER]),
    empty: formatValues([]),
  }).toStrictEqual({
    keys: { text: "string:1", number: "number:1", notANumber: "number:NaN" },
    formatted: '"alpha" | 1',
    empty: "",
  });
});

test("escapes string values when formatting", () => {
  expect(formatValues(['a"b', String.raw`c\d`, "line\nbreak"])).toBe(
    String.raw`"a\"b" | "c\\d" | "line\nbreak"`,
  );
});

test("compares literal value sets in both call forms", () => {
  const results = {
    subset: isSubsetOf(["alpha"], ["alpha", "beta"]),
    dualSubset: isSubsetOf(["alpha", "beta"])(["alpha"]),
    notSubset: isSubsetOf(["gamma"], ["alpha", "beta"]),
    emptySubset: isSubsetOf([], ["alpha"]),
    same: sameValues(["alpha", "beta"], ["beta", "alpha"]),
    dualSame: sameValues(["alpha", "beta"])(["alpha"]),
    bothEmpty: sameValues([], []),
    duplicate: sameValues([SAMPLE_NUMBER, SAMPLE_NUMBER], [SAMPLE_NUMBER, OTHER_NUMBER]),
  };

  expect(results).toStrictEqual({
    subset: true,
    dualSubset: true,
    notSubset: false,
    emptySubset: true,
    same: true,
    dualSame: false,
    bothEmpty: true,
    duplicate: false,
  });
});
