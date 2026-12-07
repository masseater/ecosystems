import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Array as Arr, Boolean as Bool, Effect, Layer, ManagedRuntime, Option, pipe } from "effect";
import { FetchHttpClient } from "effect/http";
import { TokenizerBuilder } from "lindera";
import type { Token } from "lindera";

import { dictionaryPath } from "./dictionary.ts";

/** One word as kuromojin reports it, which the Japanese rules expect. */
export interface Morpheme {
  readonly word_id: number;
  readonly word_type: "KNOWN" | "UNKNOWN";
  readonly surface_form: string;
  readonly pos: string;
  readonly pos_detail_1: string;
  readonly pos_detail_2: string;
  readonly pos_detail_3: string;
  readonly conjugated_type: string;
  readonly conjugated_form: string;
  readonly basic_form: string;
  readonly reading?: string;
  readonly pronunciation?: string;
  readonly word_position: number;
}

/** Splits text into words, as kuromojin's tokenizer does. */
export interface Tokenizer {
  readonly tokenize: (text: string) => readonly Morpheme[];
  readonly tokenizeForSentence: (text: string) => readonly Morpheme[];
}

/**
 * Stands for a detail the dictionary does not give.
 * @hime5 textlint-rule-preset-ja.tokenize.none
 */
const NONE = "*";

/**
 * Position of the part of speech among a word's details.
 * @hime5 textlint-rule-preset-ja.tokenize.pos
 */
const POS = 0;

/**
 * Position of the first part of speech subtype among a word's details.
 * @hime5 textlint-rule-preset-ja.tokenize.detail-1
 */
const DETAIL_1 = 1;

/**
 * Position of the second part of speech subtype among a word's details.
 * @hime5 textlint-rule-preset-ja.tokenize.detail-2
 */
const DETAIL_2 = 2;

/**
 * Position of the third part of speech subtype among a word's details.
 * @hime5 textlint-rule-preset-ja.tokenize.detail-3
 */
const DETAIL_3 = 3;

/**
 * Position of the conjugation type among a word's details.
 * @hime5 textlint-rule-preset-ja.tokenize.conjugated-type
 */
const CONJUGATED_TYPE = 4;

/**
 * Position of the conjugation form among a word's details.
 * @hime5 textlint-rule-preset-ja.tokenize.conjugated-form
 */
const CONJUGATED_FORM = 5;

/**
 * Position of the dictionary form among a word's details.
 * @hime5 textlint-rule-preset-ja.tokenize.basic-form
 */
const BASIC_FORM = 6;

/**
 * Position of the reading among a word's details.
 * @hime5 textlint-rule-preset-ja.tokenize.reading
 */
const READING = 7;

/**
 * Position of the pronunciation among a word's details.
 * @hime5 textlint-rule-preset-ja.tokenize.pronunciation
 */
const PRONUNCIATION = 8;

/**
 * Words are numbered from one, as kuromojin numbers them.
 * @hime5 textlint-rule-preset-ja.tokenize.first-position
 */
const FIRST_POSITION = 1;

/**
 * Most texts whose words are remembered before the memory is cleared.
 * @hime5 textlint-rule-preset-ja.tokenize.cache-size
 */
const CACHE_SIZE = 10_000;

/**
 * Turns text into UTF-8 bytes, the offsets Lindera reports in.
 * @hime5 textlint-rule-preset-ja.tokenize.encoder
 */
const encoder = new TextEncoder();

/**
 * Turns UTF-8 bytes back into text.
 * @hime5 textlint-rule-preset-ja.tokenize.decoder
 */
const decoder = new TextDecoder();

/** Reads one detail of a word, or the placeholder when it is missing. */
const field = (details: readonly string[], index: number): string =>
  pipe(
    Arr.get(details, index),
    Option.getOrElse(() => NONE),
  );

/** How a word is read and pronounced. */
type Spoken = Pick<Morpheme, "reading" | "pronunciation">;

/** Reads how a known word is read and pronounced. */
const spokenOf = (token: Token): Spoken =>
  Bool.match(token.isUnknown, {
    onTrue: (): Spoken => ({}),
    onFalse: (): Spoken => ({
      reading: field(token.details, READING),
      pronunciation: field(token.details, PRONUNCIATION),
    }),
  });

/** Tells whether the dictionary knows a word. */
const typeOf = (token: Token): Morpheme["word_type"] =>
  Bool.match(token.isUnknown, {
    onTrue: (): Morpheme["word_type"] => "UNKNOWN",
    onFalse: (): Morpheme["word_type"] => "KNOWN",
  });

/** Turns a Lindera token into the word shape kuromojin reports. */
const morphemeOf = (token: Token, position: number): Morpheme => ({
  word_id: token.wordId,
  word_type: typeOf(token),
  surface_form: token.surface,
  pos: field(token.details, POS),
  pos_detail_1: field(token.details, DETAIL_1),
  pos_detail_2: field(token.details, DETAIL_2),
  pos_detail_3: field(token.details, DETAIL_3),
  conjugated_type: field(token.details, CONJUGATED_TYPE),
  conjugated_form: field(token.details, CONJUGATED_FORM),
  basic_form: field(token.details, BASIC_FORM),
  ...spokenOf(token),
  word_position: position,
});

/** Where the walk through a text's bytes and words has reached. */
interface Walk {
  readonly offset: number;
  readonly position: number;
}

/** Turns Lindera tokens into words with their positions in the text. */
const morphemesIn = (text: string, tokens: readonly Token[]): readonly Morpheme[] => {
  const bytes = encoder.encode(text);
  const [, morphemes] = Arr.mapAccum(
    tokens,
    { offset: 0, position: FIRST_POSITION } satisfies Walk,
    (walk, token): readonly [Walk, Morpheme] => {
      const position =
        walk.position + decoder.decode(bytes.subarray(walk.offset, token.byteStart)).length;
      return [{ offset: token.byteStart, position }, morphemeOf(token, position)];
    },
  );
  return morphemes;
};

/**
 * Runs the dictionary download with an HTTP client and Node services.
 * @hime5 textlint-rule-preset-ja.tokenize.platform
 */
const platform = ManagedRuntime.make(Layer.mergeAll(FetchHttpClient.layer, nodeServices));

/**
 * Lindera tokenizer built once with the downloaded dictionary.
 * @hime5 textlint-rule-preset-ja.tokenize.lindera
 */
const lindera = Effect.cached(
  dictionaryPath().pipe(
    Effect.map((path) =>
      new TokenizerBuilder().setDictionary(path).setKeepWhitespace(true).build(),
    ),
  ),
).pipe(Effect.runSync);

/**
 * Words of recently tokenized texts, since rules tokenize the same sentence many times.
 * @hime5 textlint-rule-preset-ja.tokenize.cache
 */
const cache = new Map<string, readonly Morpheme[]>();

/** Remembers the words of a text, clearing the memory when it is full. */
const remember = (text: string, morphemes: readonly Morpheme[]): readonly Morpheme[] => {
  if (cache.size >= CACHE_SIZE) {
    cache.clear();
  }
  cache.set(text, morphemes);
  return morphemes;
};

/** Builds a kuromojin-compatible tokenizer around a splitting function. */
const tokenizerOf = (split: (text: string) => readonly Token[]): Tokenizer => {
  const tokenize = (text: string): readonly Morpheme[] =>
    pipe(
      Option.fromUndefinedOr(cache.get(text)),
      Option.getOrElse(() => remember(text, morphemesIn(text, split(text)))),
    );
  return { tokenize, tokenizeForSentence: tokenize };
};

/**
 * The tokenizer, built once from Lindera.
 * @hime5 textlint-rule-preset-ja.tokenize.loaded
 */
const loaded = lindera.pipe(Effect.map((built) => tokenizerOf((text) => built.tokenize(text))));

/** Gives the kuromojin-compatible tokenizer. */
export const getTokenizer = (): Promise<Tokenizer> => platform.runPromise(loaded);

/** Splits text into words with the kuromojin-compatible tokenizer. */
export const tokenize = (text: string): Promise<readonly Morpheme[]> =>
  platform.runPromise(loaded.pipe(Effect.map((tokenizer) => tokenizer.tokenize(text))));
