import { Array as Arr, Number as Num, Option, pipe } from "effect";
import { array, assert, nat, property, record, string } from "fast-check";
import { expect, test } from "vite-plus/test";

import { joinRegions } from "./region.ts";
import type { Region } from "./region.ts";

/** @hime5 injection-bisect.test.region.property-runs */
const PROPERTY_RUNS = { seed: 20_261_219, numRuns: 500 } as const;

/** @hime5 injection-bisect.test.region.widest */
const WIDEST = 24;

/** @hime5 injection-bisect.test.region.first */
const FIRST = 0;

/** @hime5 injection-bisect.test.region.next */
const NEXT = 1;

/** @hime5 injection-bisect.test.region.pick */
const PICK = record({ from: nat(WIDEST), length: nat(WIDEST), probability: nat(WIDEST) });

/** @hime5 injection-bisect.test.region.picks */
const PICKS = array(PICK, { maxLength: 5 });

/** @hime5 injection-bisect.test.region.texts */
const TEXTS = string({ maxLength: WIDEST });

/** @hime5 injection-bisect.test.region.pick-plan */
interface Pick {
  readonly from: number;
  readonly length: number;
  readonly probability: number;
}

const regionIn =
  (text: string) =>
  ({ from, length, probability }: Pick): Region => {
    const within = { minimum: FIRST, maximum: text.length };
    return {
      start: Num.clamp(from, within),
      end: Num.clamp(from + length, within),
      probability,
    };
  };

const coveredAt =
  (joined: readonly Region[], region: Region) =>
  (at: number): boolean =>
    Option.exists(
      Arr.findFirst(joined, ({ start, end }) => start <= at && at < end),
      ({ probability }) => probability >= region.probability,
    );

const coversAll = (text: string, picks: readonly Pick[]): void => {
  const regions = pipe(
    picks,
    Arr.map((pick) => regionIn(text)(pick)),
  );
  const joined = joinRegions(text)(regions);
  for (const region of regions) {
    for (let at = region.start; at < region.end; at += NEXT) {
      expect(coveredAt(joined, region)(at)).toBe(true);
    }
  }
};

test("joined regions cover every character and keep the highest probability", () => {
  assert(property(TEXTS, PICKS, coversAll), PROPERTY_RUNS);
});
