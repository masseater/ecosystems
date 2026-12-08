import { expect, test } from "vite-plus/test";

import { asDocument, asQuery, dot, truncate } from "./text.ts";

/** @hime5 node-repo.test.text.kept Count of leading dimensions truncation keeps. */
const KEPT = 2;

/** @hime5 node-repo.test.text.unit Length of a normalized vector. */
const UNIT = 1;

/** @hime5 node-repo.test.text.side-a First leg of a 3-4-5 right triangle, the first kept dimension. */
const SIDE_A = 3;

/** @hime5 node-repo.test.text.side-b Second leg of a 3-4-5 right triangle, the second kept dimension. */
const SIDE_B = 4;

/** @hime5 node-repo.test.text.rest Dimension dropped by truncation, which must not affect normalization. */
const REST = 12;

/** @hime5 node-repo.test.text.scale Norm of the kept 3-4 pair that each kept value is divided by. */
const SCALE = 5;

/** @hime5 node-repo.test.text.zero Value of a vector component that is zero. */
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
