import { SCRIPT_EXTENSIONS } from "@r_masseater/glossary";
import type {
  TxtHeaderNode,
  TxtNode,
  TxtParagraphNode,
  TxtStrNode,
} from "@textlint/ast-node-types";
import type { TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Option, Order, String as Str, pipe } from "effect";

import {
  blockSentences,
  encloses,
  isComma,
  isSymbol,
  isTrailingSymbol,
  reporterOf,
  textSentences,
} from "#/sentences/index.ts";
import type { Pair, Search, TokenizedSentence, Word } from "#/sentences/index.ts";

/** @hime5 textlint-rule-preset-ja.no-taigendome.quotation-marks */
const QUOTATION_MARKS: ReadonlySet<string> = new Set(["「", "『"]);

/** @hime5 textlint-rule-preset-ja.no-taigendome.parenthesis-marks */
const PARENTHESIS_MARKS: ReadonlySet<string> = new Set(["(", "（"]);

/** @hime5 textlint-rule-preset-ja.no-taigendome.footnote-definition-type */
const FOOTNOTE_DEFINITION_TYPE = "footnoteDefinition";

/** @hime5 textlint-rule-preset-ja.no-taigendome.noun */
const NOUN = "名詞";

/** @hime5 textlint-rule-preset-ja.no-taigendome.particle */
const PARTICLE = "助詞";

/** @hime5 textlint-rule-preset-ja.no-taigendome.topic-particle */
const TOPIC_PARTICLE = "係助詞";

/** @hime5 textlint-rule-preset-ja.no-taigendome.dependent */
const DEPENDENT = "非自立";

/** @hime5 textlint-rule-preset-ja.no-taigendome.auxiliary-stem */
const AUXILIARY_STEM = "助動詞語幹";

/** @hime5 textlint-rule-preset-ja.no-taigendome.quoted-by */
const QUOTED_BY = new Set([FOOTNOTE_DEFINITION_TYPE, "BlockQuote"]);

/** @hime5 textlint-rule-preset-ja.no-taigendome.blocks */
const BLOCKS = new Set(["Paragraph", "Header"]);

/** @hime5 textlint-rule-preset-ja.no-taigendome.search */
const SEARCH: Search = { whole: new Set(), sought: ["、", "，"] };

/** @hime5 textlint-rule-preset-ja.no-taigendome.taigendome-message */
const TAIGENDOME_MESSAGE =
  "読点で区切って名詞で終える「〜、〜(体言止め)」の形です。主語と述語のある文に書き直してください。";

/** @hime5 textlint-rule-preset-ja.no-taigendome.topic-message */
const TOPIC_MESSAGE =
  "短い主題の直後で読点を打つ変な区切りです。読点を外してください。たとえば「人は、」「OSSでは、」がこれに当たります。";

/** @hime5 textlint-rule-preset-ja.no-taigendome.unit */
type Unit = Word | { readonly kind: "quotation"; readonly at: number };

/** @hime5 textlint-rule-preset-ja.no-taigendome.check */
type Check = Readonly<{ message: string; test: (sentence: TokenizedSentence) => boolean }>;

const opensWith =
  (marks: ReadonlySet<string>) =>
  (pair: Pair): boolean =>
    marks.has(pair.pairMark.start);

const insideAny =
  (pairs: readonly Pair[]) =>
  (at: number): boolean =>
    pipe(
      pairs,
      Arr.some((pair) => encloses(pair, at)),
    );

const outermost = (pairs: readonly Pair[]): readonly Pair[] => {
  const inside = insideAny(pairs);
  return pipe(
    pairs,
    Arr.filter(({ range: [open] }) => !inside(open)),
  );
};

const isQuotation = opensWith(QUOTATION_MARKS);

const isParenthesis = opensWith(PARENTHESIS_MARKS);

const quotationsOf = ({ pairs }: TokenizedSentence): readonly Pair[] =>
  outermost(pipe(pairs, Arr.filter(isQuotation)));

const quotationOf = ({ range: [open] }: Pair): Unit => ({ kind: "quotation", at: open });

const unitsOf = (sentence: TokenizedSentence): readonly Unit[] => {
  const quotations = quotationsOf(sentence);
  const quoted = insideAny(quotations);
  const unquoted = pipe(
    sentence.words,
    Arr.filter((word) => !quoted(word.at)),
  );
  return Arr.sortWith(
    [...unquoted, ...pipe(quotations, Arr.map(quotationOf))],
    (unit) => unit.at,
    Order.Number,
  );
};

const clausesOf = (sentence: TokenizedSentence): readonly (readonly Unit[])[] => {
  const units = unitsOf(sentence);
  const quoted = insideAny(quotationsOf(sentence));
  const parentheses = pipe(
    sentence.pairs,
    Arr.filter(isParenthesis),
    Arr.filter(({ range: [open] }) => !quoted(open)),
  );
  const innermost = (unit: Unit): Option.Option<Pair> =>
    pipe(
      parentheses,
      Arr.findLast((pair) => encloses(pair, unit.at)),
    );
  const within = (pair: Pair): readonly Unit[] =>
    pipe(
      units,
      Arr.filter((unit) => Option.exists(innermost(unit), (found) => found === pair)),
    );
  const outside = pipe(
    units,
    Arr.filter((unit) => Option.isNone(innermost(unit))),
  );
  return [outside, ...pipe(parentheses, Arr.map(within))];
};

const isSymbolUnit = (unit: Unit): boolean => unit.kind === "morpheme" && isSymbol(unit.morpheme);

const isCommaUnit = (unit: Unit): boolean => unit.kind === "morpheme" && isComma(unit.morpheme);

const isTrailingUnit = (unit: Unit): boolean =>
  unit.kind === "morpheme" && isTrailingSymbol(unit.morpheme);

const isNounUnit = (unit: Unit): boolean => unit.kind !== "morpheme" || unit.morpheme.pos === NOUN;

const isFinalNoun = (unit: Unit): boolean =>
  unit.kind !== "morpheme" ||
  (unit.morpheme.pos === NOUN &&
    unit.morpheme.pos_detail_1 !== DEPENDENT &&
    unit.morpheme.pos_detail_2 !== AUXILIARY_STEM);

const isParticle = (unit: Unit): boolean =>
  unit.kind === "morpheme" && unit.morpheme.pos === PARTICLE;

const isTopicParticle = (unit: Unit): boolean =>
  unit.kind === "morpheme" && unit.morpheme.pos_detail_1 === TOPIC_PARTICLE;

const isContent = (unit: Unit): boolean => !isSymbolUnit(unit);

const isTaigendome = (clause: readonly Unit[]): boolean => {
  const trimmed = pipe(clause, Arr.reverse, Arr.dropWhile(isTrailingUnit), Arr.reverse);
  return (
    pipe(trimmed, Arr.some(isCommaUnit)) &&
    !Option.exists(Arr.last(trimmed), isCommaUnit) &&
    pipe(trimmed, Arr.findLast(isContent), Option.exists(isFinalNoun))
  );
};

const containsTaigendome = (sentence: TokenizedSentence): boolean =>
  pipe(clausesOf(sentence), Arr.some(isTaigendome));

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
    Arr.isReadonlyArrayNonEmpty(particles) &&
    pipe(particles, Arr.every(isParticle)) &&
    Option.exists(Arr.last(particles), isTopicParticle)
  );
};

/** @hime5 textlint-rule-preset-ja.no-taigendome.checks */
const CHECKS = [
  { message: TAIGENDOME_MESSAGE, test: containsTaigendome, slideOnly: false },
  { message: TOPIC_MESSAGE, test: isShortTopicLead, slideOnly: true },
] as const;

const messagesFrom =
  (checks: readonly Check[]) =>
  (sentence: TokenizedSentence): readonly string[] =>
    pipe(
      checks,
      Arr.filter(({ test }) => test(sentence)),
      Arr.map(({ message }) => message),
    );

const isInside =
  (types: ReadonlySet<string>) =>
  (node: TxtNode): boolean =>
    pipe(
      Option.fromNullishOr(node.parent),
      Option.exists((parent: TxtNode) => types.has(parent.type) || isInside(types)(parent)),
    );

const isCitation = isInside(QUOTED_BY);

const isInBlock = isInside(BLOCKS);

const isJsxFile = (filePath: string): boolean =>
  pipe(
    SCRIPT_EXTENSIONS,
    Arr.some((ext) => Str.endsWith(ext)(filePath)),
  );

const checksFor = (inJsx: boolean): readonly Check[] =>
  pipe(
    CHECKS,
    Arr.filter(({ slideOnly }) => inJsx || !slideOnly),
  );

/** @hime5 textlint-rule-preset-ja.no-taigendome.rule */
export const noTaigendome: TextlintRuleModule = (context) => {
  const { Syntax, getSource } = context;
  const inJsx = isJsxFile(context.getFilePath() ?? "");
  const report = reporterOf(context, messagesFrom(checksFor(inJsx)));

  const checkBlock = (node: TxtParagraphNode | TxtHeaderNode): Promise<void> => {
    if (isCitation(node)) {
      return Promise.resolve();
    }
    return report(node, blockSentences(SEARCH, node));
  };

  return {
    [Syntax.Paragraph]: checkBlock,
    [Syntax.Header]: checkBlock,
    [Syntax.Str]: (node: TxtStrNode): Promise<void> => {
      if (!inJsx || isInBlock(node) || isCitation(node)) {
        return Promise.resolve();
      }
      return report(node, textSentences(SEARCH, node.value, getSource(node)));
    },
  };
};
