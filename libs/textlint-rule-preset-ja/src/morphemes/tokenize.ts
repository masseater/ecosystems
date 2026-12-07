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

const NONE = "*";
const POS = 0;
const DETAIL_1 = 1;
const DETAIL_2 = 2;
const DETAIL_3 = 3;
const CONJUGATED_TYPE = 4;
const CONJUGATED_FORM = 5;
const BASIC_FORM = 6;
const READING = 7;
const PRONUNCIATION = 8;
const FIRST_POSITION = 1;
const CACHE_SIZE = 10_000;
const encoder = new TextEncoder();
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

const platform = ManagedRuntime.make(Layer.mergeAll(FetchHttpClient.layer, nodeServices));

const lindera = Effect.cached(
  dictionaryPath().pipe(
    Effect.map((path) =>
      new TokenizerBuilder().setDictionary(path).setKeepWhitespace(true).build(),
    ),
  ),
).pipe(Effect.runSync);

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

const loaded = lindera.pipe(Effect.map((built) => tokenizerOf((text) => built.tokenize(text))));

export const getTokenizer = (): Promise<Tokenizer> => platform.runPromise(loaded);

export const tokenize = (text: string): Promise<readonly Morpheme[]> =>
  platform.runPromise(loaded.pipe(Effect.map((tokenizer) => tokenizer.tokenize(text))));
