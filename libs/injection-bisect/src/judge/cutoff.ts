import { Array as Arr, Option, String as Str } from "effect";

/** @hime5 injection-bisect.cutoff.inception-prefix */
export const INCEPTION_PREFIX = "inception/";

/** @hime5 injection-bisect.cutoff.default-cutoff */
export const DEFAULT_CUTOFF = 0.8;

/** @hime5 injection-bisect.cutoff.inception-cutoff */
const INCEPTION_CUTOFF = 0.9;

/** @hime5 injection-bisect.cutoff.cutoffs */
const CUTOFFS: readonly (readonly [string, number])[] = [[INCEPTION_PREFIX, INCEPTION_CUTOFF]];

export const cutoffFor = (model: string): number =>
  Option.match(
    Arr.findFirst(CUTOFFS, ([provider]) => Str.startsWith(provider)(model)),
    { onNone: () => DEFAULT_CUTOFF, onSome: ([, cutoff]) => cutoff },
  );
