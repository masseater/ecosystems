import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Array as Arr, Boolean as Bool, Effect, Layer, ManagedRuntime, Option, pipe } from "effect";
import { FetchHttpClient } from "effect/http";
import { TokenizerBuilder } from "lindera";
import type { Token } from "lindera";

import { dictionaryPath } from "./dictionary.ts";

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

export interface Tokenizer {
  readonly tokenize: (text: string) => readonly Morpheme[];
  readonly tokenizeForSentence: (text: string) => readonly Morpheme[];
}

/** @hime5 textlint-rule-preset-ja.tokenize.none Stands for a detail the dictionary does not give. */
const NONE = "*";

/** @hime5 textlint-rule-preset-ja.tokenize.pos Position of the part of speech among a word's details. */
const POS = 0;

/** @hime5 textlint-rule-preset-ja.tokenize.detail-1 Position of the first part of speech subtype among a word's details. */
const DETAIL_1 = 1;

/** @hime5 textlint-rule-preset-ja.tokenize.detail-2 Position of the second part of speech subtype among a word's details. */
const DETAIL_2 = 2;

/** @hime5 textlint-rule-preset-ja.tokenize.detail-3 Position of the third part of speech subtype among a word's details. */
const DETAIL_3 = 3;

/** @hime5 textlint-rule-preset-ja.tokenize.conjugated-type Position of the conjugation type among a word's details. */
const CONJUGATED_TYPE = 4;

/** @hime5 textlint-rule-preset-ja.tokenize.conjugated-form Position of the conjugation form among a word's details. */
const CONJUGATED_FORM = 5;

/** @hime5 textlint-rule-preset-ja.tokenize.basic-form Position of the dictionary form among a word's details. */
const BASIC_FORM = 6;

/** @hime5 textlint-rule-preset-ja.tokenize.reading Position of the reading among a word's details. */
const READING = 7;

/** @hime5 textlint-rule-preset-ja.tokenize.pronunciation Position of the pronunciation among a word's details. */
const PRONUNCIATION = 8;

/** @hime5 textlint-rule-preset-ja.tokenize.first-position Words are numbered from one, as kuromojin numbers them. */
const FIRST_POSITION = 1;

/** @hime5 textlint-rule-preset-ja.tokenize.cache-size Most texts whose words are remembered before the memory is cleared. */
const CACHE_SIZE = 10_000;

/** @hime5 textlint-rule-preset-ja.tokenize.encoder Turns text into UTF-8 bytes, the offsets Lindera reports in. */
const encoder = new TextEncoder();

/** @hime5 textlint-rule-preset-ja.tokenize.decoder Turns UTF-8 bytes back into text. */
const decoder = new TextDecoder();

const field = (details: readonly string[], index: number): string =>
  pipe(
    Arr.get(details, index),
    Option.getOrElse(() => NONE),
  );

type Spoken = Pick<Morpheme, "reading" | "pronunciation">;

const spokenOf = (token: Token): Spoken =>
  Bool.match(token.isUnknown, {
    onTrue: (): Spoken => ({}),
    onFalse: (): Spoken => ({
      reading: field(token.details, READING),
      pronunciation: field(token.details, PRONUNCIATION),
    }),
  });

const typeOf = (token: Token): Morpheme["word_type"] =>
  Bool.match(token.isUnknown, {
    onTrue: (): Morpheme["word_type"] => "UNKNOWN",
    onFalse: (): Morpheme["word_type"] => "KNOWN",
  });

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

interface Walk {
  readonly offset: number;
  readonly position: number;
}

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

/** @hime5 textlint-rule-preset-ja.tokenize.platform Runs the dictionary download with an HTTP client and Node services. */
const platform = ManagedRuntime.make(Layer.mergeAll(FetchHttpClient.layer, nodeServices));

/** @hime5 textlint-rule-preset-ja.tokenize.lindera Lindera tokenizer built once with the downloaded dictionary. */
const lindera = Effect.cached(
  dictionaryPath().pipe(
    Effect.map((path) =>
      new TokenizerBuilder().setDictionary(path).setKeepWhitespace(true).build(),
    ),
  ),
).pipe(Effect.runSync);

/** @hime5 textlint-rule-preset-ja.tokenize.cache Words of recently tokenized texts, since rules tokenize the same sentence many times. */
const cache = new Map<string, readonly Morpheme[]>();

const remember = (text: string, morphemes: readonly Morpheme[]): readonly Morpheme[] => {
  if (cache.size >= CACHE_SIZE) {
    cache.clear();
  }
  cache.set(text, morphemes);
  return morphemes;
};

const tokenizerOf = (split: (text: string) => readonly Token[]): Tokenizer => {
  const tokenize = (text: string): readonly Morpheme[] =>
    pipe(
      Option.fromUndefinedOr(cache.get(text)),
      Option.getOrElse(() => remember(text, morphemesIn(text, split(text)))),
    );
  return { tokenize, tokenizeForSentence: tokenize };
};

/** @hime5 textlint-rule-preset-ja.tokenize.loaded The tokenizer, built once from Lindera. */
const loaded = lindera.pipe(Effect.map((built) => tokenizerOf((text) => built.tokenize(text))));

export const getTokenizer = (): Promise<Tokenizer> => platform.runPromise(loaded);

export const tokenize = (text: string): Promise<readonly Morpheme[]> =>
  platform.runPromise(loaded.pipe(Effect.map((tokenizer) => tokenizer.tokenize(text))));
