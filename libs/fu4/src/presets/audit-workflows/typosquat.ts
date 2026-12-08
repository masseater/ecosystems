import { Array as Arr, Option, String as Str, pipe } from "effect";

import popularActions from "#/presets/upstream/zizmor/popular-actions.json" with { type: "json" };
import popularPreCommit from "#/presets/upstream/zizmor/popular-pre-commit-repos.json" with { type: "json" };

/**
 * Characters a slug may contain, inserted one at a time to find popular slugs that a name drops a
 * character from.
 * @hime5 fu4.typosquat.slug-alphabet
 */
const ALPHABET = Arr.fromIterable("abcdefghijklmnopqrstuvwxyz0123456789-_./");

/**
 * Separators tried when joining reordered words, so a reordering with a different separator still
 * matches.
 * @hime5 fu4.typosquat.word-delimiters
 */
const DELIMITERS = Arr.fromIterable("-_/");

/**
 * Cap on how many words are reordered, keeping the permutation count bounded for long slugs.
 * @hime5 fu4.typosquat.max-words
 */
const MAX_WORDS = 5;

/**
 * Keyboard neighbours and look-alike glyphs for each character, the common mistakes a typosquatter
 * imitates.
 * @hime5 fu4.typosquat.typo-map
 */
const TYPOS: ReadonlyMap<string, readonly string[]> = new Map([
  ["1", ["2", "q", "i", "l"]],
  ["2", ["1", "q", "w", "3"]],
  ["3", ["2", "w", "e", "4"]],
  ["4", ["3", "e", "r", "5"]],
  ["5", ["4", "r", "t", "6", "s"]],
  ["6", ["5", "t", "y", "7"]],
  ["7", ["6", "y", "u", "8"]],
  ["8", ["7", "u", "i", "9"]],
  ["9", ["8", "i", "o", "0"]],
  ["0", ["9", "o", "p", "-"]],
  ["-", ["_", "0", "p", ".", ""]],
  ["_", ["-", "0", "p", ".", ""]],
  ["q", ["1", "2", "w", "a"]],
  ["w", ["2", "3", "e", "s", "a", "q", "vv"]],
  ["e", ["3", "4", "r", "d", "s", "w"]],
  ["r", ["4", "5", "t", "f", "d", "e"]],
  ["t", ["5", "6", "y", "g", "f", "r"]],
  ["y", ["6", "7", "u", "h", "t", "i"]],
  ["u", ["7", "8", "i", "j", "y", "v"]],
  ["i", ["1", "8", "9", "o", "l", "k", "j", "u", "y"]],
  ["o", ["9", "0", "p", "l", "i"]],
  ["p", ["0", "-", "o"]],
  ["a", ["q", "w", "s", "z"]],
  ["s", ["w", "d", "x", "z", "a", "5"]],
  ["d", ["e", "r", "f", "c", "x", "s"]],
  ["f", ["r", "g", "v", "c", "d"]],
  ["g", ["t", "h", "b", "v", "f"]],
  ["h", ["y", "j", "n", "b", "g"]],
  ["j", ["u", "i", "k", "m", "n", "h"]],
  ["k", ["i", "o", "l", "m", "j"]],
  ["l", ["i", "o", "p", "k", "1"]],
  ["z", ["a", "s", "x"]],
  ["x", ["z", "s", "d", "c"]],
  ["c", ["x", "d", "f", "v"]],
  ["v", ["c", "f", "g", "b", "u"]],
  ["b", ["v", "g", "h", "n"]],
  ["n", ["b", "h", "j", "m"]],
  ["m", ["n", "j", "k", "rn"]],
  [".", ["-", "_", ""]],
  ["/", ["-", "_"]],
]);

/**
 * Zero, used as a start index, an insertion width and the end of permutation recursion.
 * @hime5 fu4.typosquat.none
 */
const NONE = 0;

/**
 * One, the step to the following character or word.
 * @hime5 fu4.typosquat.next
 */
const NEXT = 1;

/**
 * Width of two adjacent characters replaced when collapsing or swapping them.
 * @hime5 fu4.typosquat.pair-width
 */
const PAIR = 2;

/**
 * Highest ASCII code point; repeated characters above it are not collapsed.
 * @hime5 fu4.typosquat.ascii-limit
 */
const ASCII_LIMIT = 127;

/**
 * Index of the code point read from a single character.
 * @hime5 fu4.typosquat.first-code-point
 */
const FIRST = 0;

/**
 * Trailing digits stripped to see whether a name differs from a popular slug only by a version
 * number.
 * @hime5 fu4.typosquat.version-suffix
 */
const VERSION_SUFFIX = /[0-9]+$/u;

/**
 * Trailing dashes left behind after the version digits are stripped.
 * @hime5 fu4.typosquat.dash-suffix
 */
const DASH_SUFFIX = /-+$/u;

/**
 * Splits a slug into words that can be reordered.
 * @hime5 fu4.typosquat.word-delimiter
 */
const WORD_DELIMITER = /[-_/]/u;

/** Tells whether a character is plain ASCII, so only such repeats count as doubled letters. */
const isAscii = (char: string): boolean =>
  Option.exists(pipe(char, Str.codePointAt(FIRST)), (code) => code <= ASCII_LIMIT);

/** Splits text into its characters, keeping surrogate pairs together. */
const charsOf = (text: string): readonly string[] => Arr.fromIterable(text);

/** Joins characters back into one string. */
const joined = (chars: readonly string[]): string => Arr.join(chars, "");

/** Owner part of an owner/repo slug, or the whole slug when it has no slash. */
const ownerOf = (slug: string): string =>
  Option.getOrElse(Arr.head(Str.split("/")(slug)), () => slug);

/**
 * Popular actions and pre-commit repositories mapped to their owners, the names a squatter would
 * imitate.
 * @hime5 fu4.typosquat.popular-corpus
 */
const CORPUS: ReadonlyMap<string, string> = new Map(
  pipe(
    Arr.appendAll(popularActions, popularPreCommit),
    Arr.filter(Str.isNonEmpty),
    Arr.map((slug) => [Str.toLowerCase(slug), Str.toLowerCase(ownerOf(slug))] as const),
  ),
);

/**
 * The kind of mistake that links a name to a popular slug, worded to complete the finding message.
 */
type Kind =
  | "omits characters in"
  | "repeats characters in"
  | "swaps characters in"
  | "swaps words in"
  | "uses a common typo for"
  | "only changes the version from";

/** Tells whether a candidate is a popular slug owned by someone other than the name's owner. */
const isKnownElsewhere =
  (owner: string) =>
  (candidate: string): boolean =>
    pipe(
      Option.fromNullishOr(CORPUS.get(candidate)),
      Option.exists((known) => known !== owner),
    );

/**
 * Reports a candidate as a squat of the kind given when it is popular under another owner and
 * differs from the name.
 */
const squatOf =
  (name: string, owner: string, kind: Kind) =>
  (candidate: string): Option.Option<string> =>
    Option.liftPredicate(
      `${kind} ${candidate}`,
      () => candidate !== name && isKnownElsewhere(owner)(candidate),
    );

/**
 * Rebuilds a name with a span of characters replaced by others, the shared step of every typo
 * generator.
 */
const replaced =
  (chars: readonly string[], index: number, width: number) =>
  (inserted: readonly string[]): string =>
    joined(Arr.flatten([Arr.take(chars, index), inserted, Arr.drop(chars, index + width)]));

/** Each pair of neighbouring characters with the index of the first. */
const adjacentPairs = (chars: readonly string[]): readonly (readonly [number, string, string])[] =>
  pipe(
    Arr.zip(chars, Arr.drop(chars, NEXT)),
    Arr.map(([left, right], index) => [index, left, right] as const),
  );

/**
 * Variants of a name with a doubled ASCII letter collapsed to one, catching names that repeat a
 * character of a popular slug.
 */
const repeated = (name: string): readonly string[] => {
  const chars = charsOf(name);
  return pipe(
    adjacentPairs(chars),
    Arr.filter(([, left, right]) => left === right && isAscii(left)),
    Arr.map(([index, left]) => replaced(chars, index, PAIR)([left])),
  );
};

/** Variants of a name with two neighbouring characters exchanged. */
const swappedCharacters = (name: string): readonly string[] => {
  const chars = charsOf(name);
  return pipe(
    adjacentPairs(chars),
    Arr.filter(([, left, right]) => left !== right),
    Arr.map(([index, left, right]) => replaced(chars, index, PAIR)([right, left])),
  );
};

/** The name without its trailing version number, when that differs from the name. */
const version = (name: string): readonly string[] => {
  const trimmed = pipe(name, Str.replace(VERSION_SUFFIX, ""), Str.replace(DASH_SUFFIX, ""));
  return Arr.filter([trimmed], (each) => Str.isNonEmpty(each) && each !== name);
};

/**
 * Variants of a name with one character inserted anywhere, catching names that leave out a
 * character of a popular slug.
 */
const omitted = (name: string): readonly string[] => {
  const chars = charsOf(name);
  return pipe(
    Arr.range(NONE, chars.length),
    Arr.flatMap((index) =>
      pipe(
        ALPHABET,
        Arr.map((letter) => replaced(chars, index, NONE)([letter])),
      ),
    ),
  );
};

/** Items with the one at an index left out. */
const without = <Value>(items: readonly Value[], index: number): readonly Value[] =>
  Arr.appendAll(Arr.take(items, index), Arr.drop(items, index + NEXT));

/** Every ordered selection of a given size from items. */
const permutations = <Value>(
  items: readonly Value[],
  size: number,
): readonly (readonly Value[])[] => {
  if (size === NONE) {
    return [[]];
  }
  return pipe(
    items,
    Arr.flatMap((item, index) =>
      pipe(
        permutations(without(items, index), size - NEXT),
        Arr.map((rest) => Arr.prepend(rest, item)),
      ),
    ),
  );
};

/** Every reordering of a name's words, joined with each delimiter. */
const swappedWords = (name: string): readonly string[] => {
  const tokens = Str.split(WORD_DELIMITER)(name);
  if (tokens.length === NEXT) {
    return [];
  }
  return pipe(
    permutations(tokens, Math.min(tokens.length, MAX_WORDS)),
    Arr.flatMap((words) =>
      pipe(
        DELIMITERS,
        Arr.map((delimiter) => Arr.join(words, delimiter)),
      ),
    ),
  );
};

/** Common typos for one character, or none when it has no entry. */
const typosOf = (char: string): readonly string[] =>
  Option.getOrElse(Option.fromNullishOr(TYPOS.get(char)), (): readonly string[] => []);

/** Variants of a name with one character replaced by a common typo. */
const typos = (name: string): readonly string[] => {
  const chars = charsOf(name);
  return pipe(
    chars,
    Arr.flatMap((char, index) =>
      pipe(
        typosOf(char),
        Arr.map((typo) => replaced(chars, index, NEXT)([typo])),
      ),
    ),
  );
};

/**
 * Typo generators paired with the kind each reports, tried in order until one finds a popular slug.
 * @hime5 fu4.typosquat.checks
 */
const CHECKS: readonly (readonly [Kind, (name: string) => readonly string[]])[] = [
  ["repeats characters in", repeated],
  ["swaps characters in", swappedCharacters],
  ["only changes the version from", version],
  ["omits characters in", omitted],
  ["swaps words in", swappedWords],
  ["uses a common typo for", typos],
];

/**
 * Memo of search results by owner and name, so each action is checked once per run.
 * @hime5 fu4.typosquat.squat-cache
 */
const squats = new Map<string, Option.Option<string>>();

/** Finds the first popular slug a name looks like a typo of, unless the name is itself popular. */
const searched = (name: string, owner: string): Option.Option<string> => {
  if (CORPUS.has(name)) {
    return Option.none();
  }
  return pipe(
    CHECKS,
    Arr.findFirst(([kind, candidates]) =>
      pipe(candidates(name), Arr.findFirst(squatOf(name, owner, kind))),
    ),
  );
};

/**
 * Describes which popular action or pre-commit repository a name imitates, for the typosquatting
 * audit.
 */
export const firstSquat =
  (name: string) =>
  (owner: string): Option.Option<string> => {
    const key = `${owner}/${name}`;
    return squats.getOrInsertComputed(key, () => searched(name, owner));
  };
