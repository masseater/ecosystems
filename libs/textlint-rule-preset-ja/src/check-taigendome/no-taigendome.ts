import type {
  TxtHeaderNode,
  TxtNode,
  TxtParagraphNode,
  TxtStrNode,
} from "@textlint/ast-node-types";
import type { TextlintRuleContext, TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Effect, Option, Order, String as Str, pipe } from "effect";

import { getTokenizer } from "#/morphemes/index.ts";
import type { Tokenizer } from "#/morphemes/index.ts";
import {
  blockSentences,
  encloses,
  isComma,
  isSymbol,
  isTrailingSymbol,
  textSentences,
} from "#/sentences/index.ts";
import type { Pair, Range, Reading, Sentence, Word } from "#/sentences/index.ts";

/** @hime5 textlint-rule-preset-ja.no-taigendome.quotation-marks */
const QUOTATION_MARKS: ReadonlySet<string> = new Set(["「", "『"]);

/** @hime5 textlint-rule-preset-ja.no-taigendome.parenthesis-marks */
const PARENTHESIS_MARKS: ReadonlySet<string> = new Set(["(", "（"]);

/** @hime5 textlint-rule-preset-ja.no-taigendome.footnote-definition-type */
const FOOTNOTE_DEFINITION_TYPE = "footnoteDefinition";

/** @hime5 textlint-rule-preset-ja.no-taigendome.jsx-file */
const JSX_EXTENSIONS = [".js", ".jsx", ".ts", ".tsx"] as const;

/** @hime5 textlint-rule-preset-ja.no-taigendome.no-offset */
const NO_OFFSET = 0;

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

/** @hime5 textlint-rule-preset-ja.no-taigendome.whole */
const WHOLE: ReadonlySet<string> = new Set();

/** @hime5 textlint-rule-preset-ja.no-taigendome.taigendome-message */
const TAIGENDOME_MESSAGE =
  "読点で区切って名詞で終える「〜、〜(体言止め)」の形です。主語と述語のある文に書き直してください。";

/** @hime5 textlint-rule-preset-ja.no-taigendome.topic-message */
const TOPIC_MESSAGE =
  "短い主題の直後で読点を打つ変な区切りです。読点を外してください。たとえば「人は、」「OSSでは、」がこれに当たります。";

/** @hime5 textlint-rule-preset-ja.no-taigendome.unit */
type Unit = Word | { readonly kind: "quotation"; readonly at: number };

/** @hime5 textlint-rule-preset-ja.no-taigendome.finding */
type Finding = Readonly<{ message: string; range: Range }>;

/** @hime5 textlint-rule-preset-ja.no-taigendome.check */
type Check = Readonly<{ message: string; test: (sentence: Sentence) => boolean }>;

/** @hime5 textlint-rule-preset-ja.no-taigendome.sentences-of */
type SentencesOf = (reading: Reading) => readonly Sentence[];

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

const quotationsOf = ({ pairs }: Sentence): readonly Pair[] =>
  outermost(pipe(pairs, Arr.filter(isQuotation)));

const quotationOf = ({ range: [open] }: Pair): Unit => ({ kind: "quotation", at: open });

const unitsOf = (sentence: Sentence): readonly Unit[] => {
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

const clausesOf = (sentence: Sentence): readonly (readonly Unit[])[] => {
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

const containsTaigendome = (sentence: Sentence): boolean =>
  pipe(clausesOf(sentence), Arr.some(isTaigendome));

const isShortTopicLead = (sentence: Sentence): boolean => {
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

const findings = (sentences: readonly Sentence[], checks: readonly Check[]): readonly Finding[] =>
  pipe(
    checks,
    Arr.flatMap(({ message, test }) =>
      pipe(
        sentences,
        Arr.filter(test),
        Arr.map(({ range }): Finding => ({ message, range })),
      ),
    ),
  );

const isCitation = (node: TxtNode): boolean =>
  pipe(
    Option.fromNullishOr(node.parent),
    Option.exists((parent: TxtNode) => QUOTED_BY.has(parent.type) || isCitation(parent)),
  );

const checkerOf =
  ({ RuleError, report, locator }: TextlintRuleContext, checks: readonly Check[]) =>
  (node: TxtNode, sentencesOf: SentencesOf): Promise<void> => {
    const reportAll = (tokenizer: Tokenizer): void => {
      for (const { message, range } of findings(sentencesOf({ tokenizer, whole: WHOLE }), checks)) {
        report(node, new RuleError(message, { padding: locator.range(range) }));
      }
    };
    return Effect.promise(getTokenizer).pipe(Effect.map(reportAll), Effect.runPromise);
  };

const isJsxFile = (filePath: string): boolean =>
  pipe(
    JSX_EXTENSIONS,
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
  const check = checkerOf(context, checksFor(inJsx));

  const checkBlock = (node: TxtParagraphNode | TxtHeaderNode): Promise<void> =>
    check(node, (reading) => blockSentences(reading, node));

  const checkStr = (node: TxtStrNode): Promise<void> => {
    const offset = pipe(
      Str.indexOf(node.value)(getSource(node)),
      Option.getOrElse(() => NO_OFFSET),
    );
    return check(node, (reading) => textSentences(reading, node.value, offset));
  };

  return {
    [Syntax.Paragraph]: (node): Promise<void> => {
      if (isCitation(node)) {
        return Promise.resolve();
      }
      return checkBlock(node);
    },
    [Syntax.Header]: checkBlock,
    [Syntax.Str]: (node): Promise<void> => {
      if (inJsx && !isCitation(node)) {
        return checkStr(node);
      }
      return Promise.resolve();
    },
  };
};
