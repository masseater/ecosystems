import { expect, test } from "vite-plus/test";

import { proseUnitsOf } from "./located.ts";

/** @hime5 injection-bisect.test.located.start */
const START = 0;

/** @hime5 injection-bisect.test.located.range-end */
const RANGE_END = 3;

/** @hime5 injection-bisect.test.located.text */
const TEXT = "abc hello world xyz";

/** @hime5 injection-bisect.test.located.spoken */
const SPOKEN = "hello world";

/** @hime5 injection-bisect.test.located.spoken-start */
const SPOKEN_START = 4;

/** @hime5 injection-bisect.test.located.spoken-end */
const SPOKEN_END = 15;

test("finds a parsed value outside the search ranges in the whole text", () => {
  expect(
    proseUnitsOf({ text: TEXT, ranges: [{ start: START, end: RANGE_END }] })([SPOKEN]),
  ).toStrictEqual([{ kind: "prose", start: SPOKEN_START, end: SPOKEN_END }]);
});
