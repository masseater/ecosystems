import type { TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Option, pipe } from "effect";

import { isDependentNoun, isNoun, isTopicParticle } from "#/morphemes/index.ts";
import type { Morpheme } from "#/morphemes/index.ts";
import {
  clausesOf,
  isCommaUnit,
  isContent,
  isMorpheme,
  isTrailingUnit,
  proseRule,
} from "#/sentences/index.ts";
import type { TokenizedSentence, Unit } from "#/sentences/index.ts";

/** @hime5 textlint-rule-preset-ja.no-taigendome.auxiliary-stem */
const AUXILIARY_STEM = "助動詞語幹";

/** @hime5 textlint-rule-preset-ja.no-taigendome.terminators */
const TERMINATORS: ReadonlySet<string> = new Set(["。", "．", "！", "？"]);

/** @hime5 textlint-rule-preset-ja.no-taigendome.comma-width */
const COMMA_WIDTH = 1;

/** @hime5 textlint-rule-preset-ja.no-taigendome.sentence-message */
const SENTENCE_MESSAGE =
  "読点で区切って名詞で終える「〜、〜(体言止め)」の形です。主語と述語のある文に書き直してください。";

/** @hime5 textlint-rule-preset-ja.no-taigendome.list-message */
const LIST_MESSAGE =
  "名詞を読点で並べた体言止めです。「名前・版・説明」のように中黒で区切るか、主語と述語のある文に書き直してください。";

const isFinalNoun = (unit: Unit): boolean =>
  unit.kind !== "morpheme" ||
  (isNoun(unit.morpheme) &&
    !isDependentNoun(unit.morpheme) &&
    unit.morpheme.pos_detail_2 !== AUXILIARY_STEM);

const endsInNoun = (units: readonly Unit[]): boolean =>
  pipe(units, Arr.findLast(isContent), Option.exists(isFinalNoun));

const withoutTrailing = (clause: readonly Unit[]): readonly Unit[] =>
  pipe(clause, Arr.reverse, Arr.dropWhile(isTrailingUnit), Arr.reverse);

const isTaigendome = (clause: readonly Unit[]): boolean => {
  const trimmed = withoutTrailing(clause);
  return (
    pipe(trimmed, Arr.some(isCommaUnit)) &&
    !Option.exists(Arr.last(trimmed), isCommaUnit) &&
    endsInNoun(trimmed)
  );
};

const isTerminator = isMorpheme(({ surface_form }: Morpheme) => TERMINATORS.has(surface_form));

const isTerminated = (clause: readonly Unit[]): boolean =>
  pipe(clause, Arr.reverse, Arr.takeWhile(isTrailingUnit), Arr.some(isTerminator));

const partsOf = (clause: readonly Unit[]): readonly (readonly Unit[])[] =>
  Arr.chop(clause, (rest): readonly [readonly Unit[], readonly Unit[]] => {
    const [part, after] = Arr.span(rest, (unit) => !isCommaUnit(unit));
    return [part, Arr.drop(after, COMMA_WIDTH)];
  });

const isList = (clause: readonly Unit[]): boolean =>
  !isTerminated(clause) &&
  !pipe(clause, Arr.some(isMorpheme(isTopicParticle))) &&
  pipe(partsOf(clause), Arr.every(endsInNoun));

const messageOf = (clause: readonly Unit[]): string => {
  if (isList(clause)) {
    return LIST_MESSAGE;
  }
  return SENTENCE_MESSAGE;
};

const messagesOf = (sentence: TokenizedSentence): readonly string[] =>
  pipe(clausesOf(sentence), Arr.filter(isTaigendome), Arr.map(messageOf), Arr.dedupe);

/** @hime5 textlint-rule-preset-ja.no-taigendome.rule */
export const noTaigendome: TextlintRuleModule = proseRule({ sought: ["、", "，"], messagesOf });
