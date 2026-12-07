import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

/**
 * Pinned commit of the Bach chorale collection so the style table is rebuilt from the same scores.
 * @hime5 fumx.corpus.bach-commit
 */
const BACH_COMMIT = "a95574f9e93b4d72a96cd390a059df4f8471ddb6";

/**
 * Raw file location of the kern scores at the pinned commit.
 * @hime5 fumx.corpus.bach-base
 */
const BACH_BASE = `https://raw.githubusercontent.com/craigsapp/bach-370-chorales/${BACH_COMMIT}/kern`;

/**
 * Highest chorale number in the collection, the end of the range fetched.
 * @hime5 fumx.corpus.bach-numbers
 */
const BACH_NUMBERS = 371;

/**
 * Width the chorale number is zero-padded to in score file names.
 * @hime5 fumx.corpus.digits
 */
const DIGITS = 3;

/**
 * Number of the first chorale in the collection.
 * @hime5 fumx.corpus.first
 */
const FIRST = 1;

/**
 * HTTP status meaning a chorale number has no score, which is skipped rather than failing.
 * @hime5 fumx.corpus.not-found
 */
const NOT_FOUND = 404;

/**
 * Number of score downloads in flight at once.
 * @hime5 fumx.corpus.parallel
 */
const PARALLEL = 16;

/**
 * Browsable link to the pinned chorale collection, cited as the source of the style table.
 * @hime5 fumx.corpus.bach-source
 */
export const BACH_SOURCE = `https://github.com/craigsapp/bach-370-chorales/tree/${BACH_COMMIT}`;

/** One chorale from the corpus with its file name and Humdrum kern text. */
export interface Score {
  readonly name: string;
  readonly kern: string;
}

/** File name of a chorale from its number, zero-padded as in the collection. */
const nameOf = (number: number): string => `chor${Str.padStart(DIGITS, "0")(String(number))}`;

/**
 * Downloads one chorale's kern file, giving nothing when the collection has no score of that
 * number.
 */
const fetchScore = Effect.fn("fetchScore")(function* fetchScore(name: string) {
  const client = yield* HttpClient.HttpClient;
  const response = yield* client.get(`${BACH_BASE}/${name}.krn`);
  if (response.status === NOT_FOUND) {
    return Option.none<Score>();
  }
  const ok = yield* HttpClientResponse.filterStatusOk(response);
  const kern = yield* ok.text;
  return Option.some({ name, kern });
});

/**
 * Downloads every Bach chorale that exists in the pinned collection, the corpus the style table is
 * built from.
 * @internal
 */
export const bachChorales = Effect.fn("bachChorales")(function* bachChorales() {
  const names = pipe(Arr.range(FIRST, BACH_NUMBERS), Arr.map(nameOf));
  const scores = yield* Effect.forEach(names, fetchScore, { concurrency: PARALLEL });
  return Arr.getSomes(scores);
});
