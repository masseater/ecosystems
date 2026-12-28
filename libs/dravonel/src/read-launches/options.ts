import { Array as Arr, Match, Option, String as Str, pipe } from "effect";

/** @hime5 dravonel.options.end-of-options */
const END_OF_OPTIONS = "--";

/** @hime5 dravonel.options.dash */
const DASH = "-";

/** @hime5 dravonel.options.next */
const NEXT = 1;

/** @hime5 dravonel.options.after-value */
const AFTER_VALUE = 2;

/**
 * @hime5 dravonel.options.valued
 * @internal
 */
export interface Valued {
  readonly letters: ReadonlySet<string>;
  readonly names: ReadonlySet<string>;
}

export const valued = (letters = "", names: readonly string[] = []): Valued => ({
  letters: new Set(letters),
  names: new Set(names),
});

export const isLong: (word: string) => boolean = Str.startsWith(END_OF_OPTIONS);

export const isOption = (word: string): boolean => Str.startsWith(DASH)(word) && word !== DASH;

const takesNextWord = (word: string, { letters, names }: Valued): boolean => {
  if (isLong(word)) {
    return names.has(Str.slice(END_OF_OPTIONS.length)(word));
  }
  const cluster = Str.slice(DASH.length)(word);
  return pipe(
    Arr.fromIterable(cluster),
    Arr.findFirstIndex((letter) => letters.has(letter)),
    Option.exists((at) => at === cluster.length - NEXT),
  );
};

export const afterOptions = (words: readonly string[], at: number, taking: Valued): number =>
  pipe(
    Arr.get(words, at),
    Option.match({
      onNone: () => at,
      onSome: (word) =>
        Match.value(word).pipe(
          Match.when(END_OF_OPTIONS, () => at + NEXT),
          Match.when(Str.isEmpty, () => at),
          Match.when(
            (given) => !isOption(given),
            () => at,
          ),
          Match.when(
            (given) => takesNextWord(given, taking),
            () => afterOptions(words, at + AFTER_VALUE, taking),
          ),
          Match.orElse(() => afterOptions(words, at + NEXT, taking)),
        ),
    }),
  );

export const hasLetter =
  (letter: string) =>
  (word: string): boolean =>
    isOption(word) && !isLong(word) && Str.includes(letter)(word);

/** @hime5 dravonel.options.given-value */
type GivenValue = Readonly<{ value: string; after: number }>;

/** @hime5 dravonel.options.wanted */
type Wanted = Readonly<{ letter: string; name: string }>;

const nextWord = (words: readonly string[], at: number): Option.Option<GivenValue> =>
  pipe(
    Arr.get(words, at + NEXT),
    Option.map((value) => ({ value, after: at + AFTER_VALUE })),
  );

const longValue = (
  words: readonly string[],
  at: number,
  { name }: Wanted,
): Option.Option<GivenValue> => {
  const word = words.at(at) ?? "";
  if (word === `${END_OF_OPTIONS}${name}`) {
    return nextWord(words, at);
  }
  const inline = `${END_OF_OPTIONS}${name}=`;
  return pipe(
    Option.liftPredicate(word, Str.startsWith(inline)),
    Option.map((given) => ({ value: Str.slice(inline.length)(given), after: at + NEXT })),
  );
};

const clusterValue = (
  words: readonly string[],
  at: number,
  { letter }: Wanted,
): Option.Option<GivenValue> => {
  const word = words.at(at) ?? "";
  return pipe(
    Option.liftPredicate(word, hasLetter(letter)),
    Option.flatMap(Str.indexOf(letter)),
    Option.flatMap((found) => {
      const inline = Str.slice(found + letter.length)(word);
      if (Str.isEmpty(inline)) {
        return nextWord(words, at);
      }
      return Option.some({ value: inline, after: at + NEXT });
    }),
  );
};

export const optionValue = (
  words: readonly string[],
  { from, until }: Readonly<{ from: number; until: number }>,
  wanted: Wanted,
): Option.Option<GivenValue> =>
  pipe(
    Arr.range(from, until),
    Arr.filter((at) => at < until),
    Arr.map((at) =>
      pipe(
        longValue(words, at, wanted),
        Option.orElse(() => clusterValue(words, at, wanted)),
      ),
    ),
    Arr.getSomes,
    Arr.head,
  );
