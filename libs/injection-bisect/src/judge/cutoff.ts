import { Array as Arr, Option, String as Str } from "effect";

/**
 * Probability at or above which a judge model's verdict counts as a prompt injection when no
 * provider-specific value applies.
 * @hime5 injection-bisect.cutoff.default-cutoff
 */
export const DEFAULT_CUTOFF = 0.8;

/**
 * Stricter threshold for Inception models, whose probabilities run higher on harmless text.
 * @hime5 injection-bisect.cutoff.inception-cutoff
 */
const INCEPTION_CUTOFF = 0.9;

/**
 * Model-id prefixes paired with the detection threshold their models need instead of the default.
 * @hime5 injection-bisect.cutoff.cutoffs
 */
const CUTOFFS: readonly (readonly [string, number])[] = [["inception/", INCEPTION_CUTOFF]];

/** Picks the detection threshold for a model from its provider prefix. */
export const cutoffFor = (model: string): number =>
  Option.match(
    Arr.findFirst(CUTOFFS, ([provider]) => Str.startsWith(provider)(model)),
    { onNone: () => DEFAULT_CUTOFF, onSome: ([, cutoff]) => cutoff },
  );
