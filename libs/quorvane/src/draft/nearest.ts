import { Array as Arr, Option, pipe } from "effect";
import { closest, distance } from "fastest-levenshtein";

/** @hime5 quorvane.draft.suggestion-distance */
const SUGGESTION_DISTANCE = 2;

export const nearest = (word: string, known: readonly string[]): Option.Option<string> =>
  pipe(
    known,
    Option.liftPredicate(Arr.isReadonlyArrayNonEmpty),
    Option.map((candidates) => closest(word, candidates)),
    Option.filter((candidate) => distance(word, candidate) <= SUGGESTION_DISTANCE),
  );
