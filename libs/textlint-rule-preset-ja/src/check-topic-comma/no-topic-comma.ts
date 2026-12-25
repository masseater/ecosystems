import type { TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Option, pipe } from "effect";

import { isNoun, isParticle, isTopicParticle } from "#/morphemes/index.ts";
import { isCommaUnit, isContent, isMorpheme, proseRule, unitsOf } from "#/sentences/index.ts";
import type { TokenizedSentence, Unit } from "#/sentences/index.ts";

/** @hime5 textlint-rule-preset-ja.no-topic-comma.message */
const MESSAGE =
  "短い主題の直後で読点を打つ変な区切りです。読点を外してください。たとえば「人は、」「OSSでは、」がこれに当たります。";

const isNounUnit = (unit: Unit): boolean => unit.kind !== "morpheme" || isNoun(unit.morpheme);

const isShortTopicLead = (sentence: TokenizedSentence): boolean => {
  const units = unitsOf(sentence);
  const lead = pipe(
    units,
    Arr.takeWhile((unit) => !isCommaUnit(unit)),
    Arr.filter(isContent),
  );
  const [nouns, particles] = Arr.span(lead, isNounUnit);
  return (
    pipe(units, Arr.some(isCommaUnit)) &&
    Arr.isReadonlyArrayNonEmpty(nouns) &&
    pipe(particles, Arr.every(isMorpheme(isParticle))) &&
    Option.exists(Arr.last(particles), isMorpheme(isTopicParticle))
  );
};

const messagesOf = (sentence: TokenizedSentence): readonly string[] => {
  if (isShortTopicLead(sentence)) {
    return [MESSAGE];
  }
  return [];
};

/** @hime5 textlint-rule-preset-ja.no-topic-comma.rule */
export const noTopicComma: TextlintRuleModule = proseRule({ sought: ["、", "，"], messagesOf });
