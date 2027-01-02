import { Array as Arr, Option, String as Str, pipe } from "effect";
import { expect, test } from "vite-plus/test";

import { decodedTextIn } from "./decoded.ts";
import type { DecodedText } from "./parser.ts";

/** @hime5 injection-bisect.test.decoded.reference-count */
const REFERENCE_COUNT = 2000;

/** @hime5 injection-bisect.test.decoded.span-count */
const SPAN_COUNT = 2000;

/** @hime5 injection-bisect.test.decoded.reference-stride */
const REFERENCE_STRIDE = 10;

/** @hime5 injection-bisect.test.decoded.reference-width */
const REFERENCE_WIDTH = 3;

/** @hime5 injection-bisect.test.decoded.text-width */
const TEXT_WIDTH = REFERENCE_COUNT * REFERENCE_STRIDE;

/** @hime5 injection-bisect.test.decoded.maximum-reads */
const MAXIMUM_READS = 200_000;

/** @hime5 injection-bisect.test.decoded.replacement */
const REPLACEMENT = "XYZ";

test("reads only the references of the asked range after sorting once", () => {
  const readings: string[] = [];
  const references = Arr.makeBy(REFERENCE_COUNT, (index): DecodedText => ({
    get start(): number {
      readings.push("start");
      return index * REFERENCE_STRIDE;
    },
    get end(): number {
      readings.push("end");
      return index * REFERENCE_STRIDE + REFERENCE_WIDTH;
    },
    text: REPLACEMENT,
  }));
  const text = Str.repeat(TEXT_WIDTH)("a");
  const textIn = decodedTextIn(text, references);
  const spans = Arr.makeBy(SPAN_COUNT, (index) => ({
    start: index * REFERENCE_STRIDE,
    end: index * REFERENCE_STRIDE + REFERENCE_WIDTH,
  }));
  const results = pipe(
    spans,
    Arr.map((span) => textIn(span)),
  );
  const last = Option.getOrElse(Arr.last(results), () => "");

  expect(last).toBe(REPLACEMENT);
  expect(readings.length).toBeLessThan(MAXIMUM_READS);
});

test("orders references before lookup", () => {
  const text = "abcdef";

  expect(
    decodedTextIn(text, [
      { start: 4, end: 5, text: "X" },
      { start: 1, end: 2, text: "Y" },
    ])({ start: 0, end: 6 }),
  ).toBe("aYcdXf");
});
