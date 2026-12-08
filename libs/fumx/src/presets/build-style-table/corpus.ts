import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

/** @hime5 fumx.corpus.bach-commit Pinned commit of the Bach chorale collection so the style table is rebuilt from the same scores. */
const BACH_COMMIT = "a95574f9e93b4d72a96cd390a059df4f8471ddb6";

/** @hime5 fumx.corpus.bach-base Raw file location of the kern scores at the pinned commit. */
const BACH_BASE = `https://raw.githubusercontent.com/craigsapp/bach-370-chorales/${BACH_COMMIT}/kern`;

/** @hime5 fumx.corpus.bach-numbers Highest chorale number in the collection, the end of the range fetched. */
const BACH_NUMBERS = 371;

/** @hime5 fumx.corpus.digits Width the chorale number is zero-padded to in score file names. */
const DIGITS = 3;

/** @hime5 fumx.corpus.first Number of the first chorale in the collection. */
const FIRST = 1;

/** @hime5 fumx.corpus.not-found HTTP status meaning a chorale number has no score, which is skipped rather than failing. */
const NOT_FOUND = 404;

/** @hime5 fumx.corpus.parallel Number of score downloads in flight at once. */
const PARALLEL = 16;

/** @hime5 fumx.corpus.bach-source Browsable link to the pinned chorale collection, cited as the source of the style table. */
export const BACH_SOURCE = `https://github.com/craigsapp/bach-370-chorales/tree/${BACH_COMMIT}`;

export interface Score {
  readonly name: string;
  readonly kern: string;
}

const nameOf = (number: number): string => `chor${Str.padStart(DIGITS, "0")(String(number))}`;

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

/** @internal */
export const bachChorales = Effect.fn("bachChorales")(function* bachChorales() {
  const names = pipe(Arr.range(FIRST, BACH_NUMBERS), Arr.map(nameOf));
  const scores = yield* Effect.forEach(names, fetchScore, { concurrency: PARALLEL });
  return Arr.getSomes(scores);
});
