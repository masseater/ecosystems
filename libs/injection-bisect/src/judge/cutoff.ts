import { Array as Arr, Option, String as Str } from "effect";

/** @hime5 injection-bisect.cutoff.default-cutoff Probability at or above which a judge model's verdict counts as a prompt injection when no provider-specific value applies. */
export const DEFAULT_CUTOFF = 0.8;

/** @hime5 injection-bisect.cutoff.inception-cutoff Stricter threshold for Inception models, whose probabilities run higher on harmless text. */
const INCEPTION_CUTOFF = 0.9;

/** @hime5 injection-bisect.cutoff.cutoffs Model-id prefixes paired with the detection threshold their models need instead of the default. */
const CUTOFFS: readonly (readonly [string, number])[] = [["inception/", INCEPTION_CUTOFF]];

export const cutoffFor = (model: string): number =>
  Option.match(
    Arr.findFirst(CUTOFFS, ([provider]) => Str.startsWith(provider)(model)),
    { onNone: () => DEFAULT_CUTOFF, onSome: ([, cutoff]) => cutoff },
  );
