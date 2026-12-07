import { expect, test } from "vite-plus/test";

import { asDocument, asQuery, dot, truncate } from "./text.ts";

const KEPT = 2;
const UNIT = 1;
const SIDE_A = 3;
const SIDE_B = 4;
const REST = 12;
const SCALE = 5;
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
