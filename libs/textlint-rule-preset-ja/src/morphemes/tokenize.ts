import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { Array as Arr, Duration, Effect, Exit, Layer, ManagedRuntime, flow } from "effect";
import { FetchHttpClient } from "effect/http";
import { TokenizerBuilder } from "lindera";
import type { Token } from "lindera";

import { dictionaryPath } from "./dictionary.ts";

/** @hime5 textlint-rule-preset-ja.tokenize.morpheme */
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

/** @hime5 textlint-rule-preset-ja.tokenize.tokenizer */
export interface Tokenizer {
  readonly tokenize: (text: string) => readonly Morpheme[];
  readonly tokenizeForSentence: (text: string) => readonly Morpheme[];
}

/** @hime5 textlint-rule-preset-ja.tokenize.unknown-feature */
const UNKNOWN_FEATURE = "*";

/** @hime5 textlint-rule-preset-ja.tokenize.pos */
const POS = 0;

/** @hime5 textlint-rule-preset-ja.tokenize.detail-1 */
const DETAIL_1 = 1;

/** @hime5 textlint-rule-preset-ja.tokenize.detail-2 */
const DETAIL_2 = 2;

/** @hime5 textlint-rule-preset-ja.tokenize.detail-3 */
const DETAIL_3 = 3;

/** @hime5 textlint-rule-preset-ja.tokenize.conjugated-type */
const CONJUGATED_TYPE = 4;

/** @hime5 textlint-rule-preset-ja.tokenize.conjugated-form */
const CONJUGATED_FORM = 5;

/** @hime5 textlint-rule-preset-ja.tokenize.basic-form */
const BASIC_FORM = 6;

/** @hime5 textlint-rule-preset-ja.tokenize.reading */
const READING = 7;

/** @hime5 textlint-rule-preset-ja.tokenize.pronunciation */
const PRONUNCIATION = 8;

/** @hime5 textlint-rule-preset-ja.tokenize.first-position */
const FIRST_POSITION = 1;

/** @hime5 textlint-rule-preset-ja.tokenize.cache-size */
const CACHE_SIZE = 10_000;

const field = (details: readonly string[], index: number): string =>
  details[index] ?? UNKNOWN_FEATURE;

type Features = Omit<Morpheme, "word_id" | "surface_form" | "word_position">;

const spokenOf = ({ details, isUnknown }: Token): Pick<Features, "reading" | "pronunciation"> => {
  if (isUnknown) {
    return {};
  }
  return { reading: field(details, READING), pronunciation: field(details, PRONUNCIATION) };
};

const typeOf = ({ isUnknown }: Token): Morpheme["word_type"] => {
  if (isUnknown) {
    return "UNKNOWN";
  }
  return "KNOWN";
};

const featuresOf = (token: Token): Features => ({
  word_type: typeOf(token),
  pos: field(token.details, POS),
  pos_detail_1: field(token.details, DETAIL_1),
  pos_detail_2: field(token.details, DETAIL_2),
  pos_detail_3: field(token.details, DETAIL_3),
  conjugated_type: field(token.details, CONJUGATED_TYPE),
  conjugated_form: field(token.details, CONJUGATED_FORM),
  basic_form: field(token.details, BASIC_FORM),
  ...spokenOf(token),
});

const rememberedFeatures = (): ((token: Token) => Features) => {
  const metWords: Readonly<Record<Morpheme["word_type"], Map<number, Features>>> = {
    KNOWN: new Map(),
    UNKNOWN: new Map(),
  };
  return (token) =>
    metWords[typeOf(token)].getOrInsertComputed(token.wordId, () => featuresOf(token));
};

const morphemesOf = (
  tokens: readonly Token[],
  featuresIn: (token: Token) => Features,
): readonly Morpheme[] => {
  const [, morphemes] = Arr.mapAccum(
    tokens,
    FIRST_POSITION,
    (position, token): readonly [number, Morpheme] => [
      position + token.surface.length,
      {
        ...featuresIn(token),
        word_id: token.wordId,
        surface_form: token.surface,
        word_position: position,
      },
    ],
  );
  return morphemes;
};

/** @hime5 textlint-rule-preset-ja.tokenize.platform */
const platform = ManagedRuntime.make(
  Layer.mergeAll(FetchHttpClient.layer, nodeFileSystem, nodePath),
);

const tokenizerOf = (split: (text: string) => readonly Token[]): Tokenizer => {
  const cache = new Map<string, readonly Morpheme[]>();
  const featuresIn = rememberedFeatures();
  const remember = (text: string): readonly Morpheme[] => {
    const morphemes = morphemesOf(split(text), featuresIn);
    if (cache.size >= CACHE_SIZE) {
      cache.clear();
    }
    cache.set(text, morphemes);
    return morphemes;
  };
  const tokenize = (text: string): readonly Morpheme[] => cache.get(text) ?? remember(text);
  return { tokenize, tokenizeForSentence: tokenize };
};

const keptOnceLoaded = Exit.match({
  onFailure: () => Duration.zero,
  onSuccess: () => Duration.infinity,
});

/** @internal */
export const tokenizerFrom = <Failure, Services>(
  dictionary: Effect.Effect<string, Failure, Services>,
): Effect.Effect<Tokenizer, Failure, Services> =>
  Effect.cachedWithTTL(
    dictionary.pipe(
      Effect.map((path) => {
        const lindera = new TokenizerBuilder().setDictionary(path).setKeepWhitespace(true).build();
        return tokenizerOf((text) => lindera.tokenize(text));
      }),
    ),
    keptOnceLoaded,
  ).pipe(Effect.runSync);

/** @hime5 textlint-rule-preset-ja.tokenize.loaded */
const loaded = tokenizerFrom(dictionaryPath());

export const getTokenizer: () => Promise<Tokenizer> = flow(() => loaded, platform.runPromise);

export const tokenize: (text: string) => Promise<readonly Morpheme[]> = flow(
  (text: string) => loaded.pipe(Effect.map((tokenizer) => tokenizer.tokenize(text))),
  platform.runPromise,
);
