import { expect, test } from "vite-plus/test";

import { formatPlaceholders } from "./format-placeholders.ts";

/**
 * Index of the `{0}` placeholder expected in format strings.
 * @hime5 fu4.test.format-placeholders.first-index
 */
const FIRST = 0;

/**
 * Index of the `{1}` placeholder expected in format strings.
 * @hime5 fu4.test.format-placeholders.second-index
 */
const SECOND = 1;

/**
 * Index of the `{2}` placeholder, found after multibyte text.
 * @hime5 fu4.test.format-placeholders.third-index
 */
const THIRD = 2;

/** Collects the placeholder indexes found in a format string into an array. */
const holders = (format: string): readonly number[] => [...formatPlaceholders(format)];

test("finds numbered placeholders", () => {
  expect(holders("{0} and {1}")).toStrictEqual([FIRST, SECOND]);
});

test("skips escaped braces", () => {
  expect(holders("{{0}}")).toStrictEqual([]);
  expect(holders("{{{0}}}")).toStrictEqual([FIRST]);
});

test("ignores non-numeric braces and counts multibyte text", () => {
  expect(holders("{x} {} あ{2}")).toStrictEqual([THIRD]);
});
