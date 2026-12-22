import { Option } from "effect";
import { closest, distance } from "fastest-levenshtein";

/** @hime5 quorvane.draft.suggestion-distance */
const SUGGESTION_DISTANCE = 2;

export const nearest = (word: string, known: readonly string[]): Option.Option<string> =>
  Option.some(closest(word, known)).pipe(
    Option.filter((candidate) => distance(word, candidate) <= SUGGESTION_DISTANCE),
  );
