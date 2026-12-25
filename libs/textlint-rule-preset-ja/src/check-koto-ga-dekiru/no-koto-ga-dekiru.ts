import type { TextlintRuleModule } from "@textlint/types";
import { Array as Arr, pipe } from "effect";

import { isNoun, isParticle, isPlainForm, isVerb } from "#/morphemes/index.ts";
import type { Morpheme } from "#/morphemes/index.ts";
import { isMorpheme, proseRule, unitsOf } from "#/sentences/index.ts";
import type { TokenizedSentence, Unit } from "#/sentences/index.ts";

/** @hime5 textlint-rule-preset-ja.no-koto-ga-dekiru.do */
const DO = "する";

/** @hime5 textlint-rule-preset-ja.no-koto-ga-dekiru.thing */
const THING = "こと";

/** @hime5 textlint-rule-preset-ja.no-koto-ga-dekiru.subject */
const SUBJECT = "が";

/** @hime5 textlint-rule-preset-ja.no-koto-ga-dekiru.can */
const CAN: ReadonlySet<string> = new Set(["できる", "出来る"]);

/** @hime5 textlint-rule-preset-ja.no-koto-ga-dekiru.message */
const MESSAGE =
  "「〜ことができる」は遠回しな言い方です。「絞れる」「使えない」「置き換えられる」のように、動詞を可能の形に変えてください。";

/** @hime5 textlint-rule-preset-ja.no-koto-ga-dekiru.phrase */
const PHRASE = [
  isMorpheme(
    (morpheme: Morpheme) => isVerb(morpheme) && isPlainForm(morpheme) && morpheme.basic_form !== DO,
  ),
  isMorpheme((morpheme: Morpheme) => isNoun(morpheme) && morpheme.basic_form === THING),
  isMorpheme((morpheme: Morpheme) => isParticle(morpheme) && morpheme.basic_form === SUBJECT),
  isMorpheme((morpheme: Morpheme) => isVerb(morpheme) && CAN.has(morpheme.basic_form)),
] as const;

const isPhrase = (units: readonly Unit[]): boolean =>
  pipe(
    Arr.zip(PHRASE, units),
    Arr.every(([test, unit]) => test(unit)),
  );

const messagesOf = (sentence: TokenizedSentence): readonly string[] => {
  if (pipe(unitsOf(sentence), Arr.window(PHRASE.length), Arr.some(isPhrase))) {
    return [MESSAGE];
  }
  return [];
};

/** @hime5 textlint-rule-preset-ja.no-koto-ga-dekiru.rule */
export const noKotoGaDekiru: TextlintRuleModule = proseRule({
  sought: ["ことができ", "ことが出来"],
  messagesOf,
});
