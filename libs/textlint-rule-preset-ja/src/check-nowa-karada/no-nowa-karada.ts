import type { TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Option, pipe } from "effect";

import {
  isAuxiliary,
  isDependentNoun,
  isNoun,
  isParticle,
  isTopicMarker,
} from "#/morphemes/index.ts";
import type { Morpheme } from "#/morphemes/index.ts";
import { clausesOf, isMorpheme, isTrailingUnit, proseRule } from "#/sentences/index.ts";
import type { TokenizedSentence, Unit } from "#/sentences/index.ts";

/** @hime5 textlint-rule-preset-ja.no-nowa-karada.not */
const NOT = "ない";

/** @hime5 textlint-rule-preset-ja.no-nowa-karada.because */
const BECAUSE = "から";

/** @hime5 textlint-rule-preset-ja.no-nowa-karada.conjunction */
const CONJUNCTION = "接続助詞";

/** @hime5 textlint-rule-preset-ja.no-nowa-karada.sake */
const SAKE = "ため";

/** @hime5 textlint-rule-preset-ja.no-nowa-karada.fact */
const FACT = "の";

/** @hime5 textlint-rule-preset-ja.no-nowa-karada.reason-nouns */
const REASON_NOUNS: ReadonlySet<string> = new Set(["理由", "原因", "目的"]);

/** @hime5 textlint-rule-preset-ja.no-nowa-karada.topic-width */
const TOPIC_WIDTH = 2;

/** @hime5 textlint-rule-preset-ja.no-nowa-karada.message */
const MESSAGE =
  "理由を後ろに回した「〜のは〜からだ」「〜のは〜ためだ」の形です。「遅いのは通信が多いからだ」は「通信が多いので遅い」のように、理由を先に書いてください。";

const isCopula = isMorpheme(
  (morpheme: Morpheme) => isAuxiliary(morpheme) && morpheme.basic_form !== NOT,
);

const isReason = isMorpheme(
  (morpheme: Morpheme) =>
    (isParticle(morpheme) &&
      morpheme.pos_detail_1 === CONJUNCTION &&
      morpheme.basic_form === BECAUSE) ||
    (isDependentNoun(morpheme) && morpheme.basic_form === SAKE),
);

const isFact = isMorpheme(
  (morpheme: Morpheme) => isDependentNoun(morpheme) && morpheme.basic_form === FACT,
);

const isReasonNoun = isMorpheme(
  (morpheme: Morpheme) => isNoun(morpheme) && REASON_NOUNS.has(morpheme.basic_form),
);

const isAboutFact = (reversed: readonly Unit[]): boolean =>
  pipe(
    Arr.window(reversed, TOPIC_WIDTH),
    Arr.filter(([marker]) => isMorpheme(isTopicMarker)(marker)),
    Arr.map(([, topic]) => topic),
    Arr.findFirst((topic) => isFact(topic) || isReasonNoun(topic)),
    Option.exists(isFact),
  );

const isReasonLast = (clause: readonly Unit[]): boolean => {
  const reversed = pipe(clause, Arr.reverse, Arr.dropWhile(isTrailingUnit));
  const [copula, before] = Arr.span(reversed, isCopula);
  return (
    Arr.isReadonlyArrayNonEmpty(copula) &&
    Option.exists(Arr.head(before), isReason) &&
    isAboutFact(before)
  );
};

const messagesOf = (sentence: TokenizedSentence): readonly string[] => {
  if (pipe(clausesOf(sentence), Arr.some(isReasonLast))) {
    return [MESSAGE];
  }
  return [];
};

/** @hime5 textlint-rule-preset-ja.no-nowa-karada.rule */
export const noNowaKarada: TextlintRuleModule = proseRule({
  sought: ["からだ", "からで", "ためだ", "ためで"],
  messagesOf,
});
