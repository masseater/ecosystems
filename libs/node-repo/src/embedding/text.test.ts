import { expect, test } from "vite-plus/test";

import { asDocument, asQuery, dot, truncate } from "./text.ts";

/**
 * Count of leading dimensions truncation keeps.
 * @hime5 node-repo.test.text.kept
 */
const KEPT = 2;

/**
 * Length of a normalized vector.
 * @hime5 node-repo.test.text.unit
 */
const UNIT = 1;

/**
 * First leg of a 3-4-5 right triangle, the first kept dimension.
 * @hime5 node-repo.test.text.side-a
 */
const SIDE_A = 3;

/**
 * Second leg of a 3-4-5 right triangle, the second kept dimension.
 * @hime5 node-repo.test.text.side-b
 */
const SIDE_B = 4;

/**
 * Dimension dropped by truncation, which must not affect normalization.
 * @hime5 node-repo.test.text.rest
 */
const REST = 12;

/**
 * Norm of the kept 3-4 pair that each kept value is divided by.
 * @hime5 node-repo.test.text.scale
 */
const SCALE = 5;

/**
 * Value of a vector component that is zero.
 * @hime5 node-repo.test.text.zero
 */
const ZERO = 0;

test("a query carries the search task prefix", () => {
  expect(asQuery("D1 にテーブルを足す")).toBe("task: search result | query: D1 にテーブルを足す");
});

test("a document carries its title or none", () => {
  expect(asDocument({ text: "body" })).toBe("title: none | text: body");
  expect(asDocument({ text: "body", title: "db" })).toBe("title: db | text: body");
});

test("truncating keeps the leading dimensions and normalizes them", () => {
  const vector = truncate([SIDE_A, SIDE_B, REST], KEPT);

  expect(vector).toStrictEqual([SIDE_A / SCALE, SIDE_B / SCALE]);
  expect(dot(vector, vector)).toBeCloseTo(UNIT);
});

test("a zero vector stays zero", () => {
  expect(truncate(KEPT)([ZERO, ZERO, UNIT])).toStrictEqual([ZERO, ZERO]);
});
