import type { TxtLinkNode, TxtNode, TxtParentNode } from "@textlint/ast-node-types";
import type { TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";

import { maskedSource, outermost } from "#/masked-source.ts";
import type { Inline, Mask } from "#/masked-source.ts";
import { tokenize } from "#/morphemes/index.ts";
import type { Morpheme } from "#/morphemes/index.ts";
import { sentenceRanges } from "#/sentence-ranges.ts";
import type { Range } from "#/sentence-ranges.ts";

/** @hime5 textlint-rule-preset-ja.no-taigendome.comma */
const COMMA = /[、，]/u;

/** @hime5 textlint-rule-preset-ja.no-taigendome.parentheses */
const PARENTHESES = /[(（](?<inner>[^()（）]*)[)）]/gu;

/** @hime5 textlint-rule-preset-ja.no-taigendome.footnote-definition-type */
const FOOTNOTE_DEFINITION_TYPE = "footnoteDefinition";

/** @hime5 textlint-rule-preset-ja.no-taigendome.footnote-reference-type */
const FOOTNOTE_REFERENCE_TYPE = "footnoteReference";

/** @hime5 textlint-rule-preset-ja.no-taigendome.blank */
const BLANK = " ";

/** @hime5 textlint-rule-preset-ja.no-taigendome.quoted */
const QUOTED = /『[^』]*』|「[^」]*」/gu;

/** @hime5 textlint-rule-preset-ja.no-taigendome.quoted-standin */
const QUOTED_STANDIN = "『作品』";

/** @hime5 textlint-rule-preset-ja.no-taigendome.trailing-symbols */
const TRAILING_SYMBOLS = /[\s。．.！!？?」』\]】:：*_`~"'〜…-]+$/u;

/** @hime5 textlint-rule-preset-ja.no-taigendome.continued */
const CONTINUED = /[、，]$/u;

/** @hime5 textlint-rule-preset-ja.no-taigendome.first-lead */
const FIRST_LEAD = /^(?<lead>[^、，]*)[、，]/u;

/** @hime5 textlint-rule-preset-ja.no-taigendome.jsx-file */
const JSX_EXTENSIONS = [".js", ".jsx", ".ts", ".tsx"] as const;

/** @hime5 textlint-rule-preset-ja.no-taigendome.last */
const LAST = -1;

/** @hime5 textlint-rule-preset-ja.no-taigendome.not-found */
const NOT_FOUND = -1;

/** @hime5 textlint-rule-preset-ja.no-taigendome.last-token-count */
const LAST_TOKEN_COUNT = 1;

/** @hime5 textlint-rule-preset-ja.no-taigendome.no-offset */
const NO_OFFSET = 0;

/** @hime5 textlint-rule-preset-ja.no-taigendome.min-nouns */
const MIN_NOUNS = 1;

/** @hime5 textlint-rule-preset-ja.no-taigendome.noun */
const NOUN = "名詞";

/** @hime5 textlint-rule-preset-ja.no-taigendome.topic-particle */
const TOPIC_PARTICLE = "係助詞";

/** @hime5 textlint-rule-preset-ja.no-taigendome.dependent */
const DEPENDENT = "非自立";

/** @hime5 textlint-rule-preset-ja.no-taigendome.auxiliary-stem */
const AUXILIARY_STEM = "助動詞語幹";

/** @hime5 textlint-rule-preset-ja.no-taigendome.quoted-by */
const QUOTED_BY = new Set([FOOTNOTE_DEFINITION_TYPE, "BlockQuote"]);

/** @hime5 textlint-rule-preset-ja.no-taigendome.taigendome-message */
const TAIGENDOME_MESSAGE =
  "読点で区切って名詞で終える「〜、〜(体言止め)」の形です。主語と述語のある文に書き直してください。";

/** @hime5 textlint-rule-preset-ja.no-taigendome.topic-message */
const TOPIC_MESSAGE =
  "短い主題の直後で読点を打つ変な区切りです。読点を外してください。たとえば「人は、」「OSSでは、」がこれに当たります。";

/** @hime5 textlint-rule-preset-ja.no-taigendome.token */
type Token = Morpheme;

/** @hime5 textlint-rule-preset-ja.no-taigendome.finding */
type Finding = Readonly<{ message: string; range: Range }>;

/** @hime5 textlint-rule-preset-ja.no-taigendome.check */
type Check = Readonly<{ message: string; test: (sentence: string) => Effect.Effect<boolean> }>;

const contentTokens = (text: string): Effect.Effect<readonly Token[]> =>
  pipe(
    Effect.promise(() => tokenize(text)),
    Effect.map(Arr.filter((token) => token.pos !== "記号")),
  );

const isTaigendome = (text: string): Effect.Effect<boolean> => {
  const trimmed = Str.replace(TRAILING_SYMBOLS, "")(text);
  if (!COMMA.test(trimmed) || CONTINUED.test(trimmed)) {
    return Effect.succeed(false);
  }
  return pipe(
    contentTokens(trimmed),
    Effect.map((tokens) =>
      pipe(
        Arr.takeRight(tokens, LAST_TOKEN_COUNT),
        Arr.some(
          (token) =>
            token.pos === NOUN &&
            token.pos_detail_1 !== DEPENDENT &&
            token.pos_detail_2 !== AUXILIARY_STEM,
        ),
      ),
    ),
  );
};

const blank = (range: Range): Mask => ({ range, mark: BLANK });

const linkSyntax = ({ range: [start, end], children }: TxtLinkNode): readonly Mask[] => {
  const ranges = pipe(
    children,
    Arr.map(({ range }) => range),
  );
  const gapStarts = [
    start,
    ...pipe(
      ranges,
      Arr.map(([, to]) => to),
    ),
  ];
  const gapEnds = [
    ...pipe(
      ranges,
      Arr.map(([from]) => from),
    ),
    end,
  ];
  return pipe(gapStarts, Arr.zip(gapEnds), Arr.map(blank));
};

const markup = (node: Inline): Option.Option<readonly Mask[]> => {
  if (node.type === "Link") {
    return Option.some(linkSyntax(node));
  }
  const type: string = node.type;
  if (type === FOOTNOTE_REFERENCE_TYPE) {
    return Option.some([blank(node.range)]);
  }
  return Option.none();
};

const proseOf = (source: string, node: TxtParentNode): string =>
  maskedSource(source, node.range, Arr.flatten(outermost(node, markup)));

const clauses = (sentence: string): readonly string[] => {
  const text = Str.replaceAll(QUOTED, QUOTED_STANDIN)(sentence);
  return [
    Str.replaceAll(PARENTHESES, "")(text),
    ...Arr.map(Arr.fromIterable(Str.matchAll(PARENTHESES)(text)), (match) => match.at(LAST) ?? ""),
  ];
};

const containsTaigendome = (sentence: string): Effect.Effect<boolean> =>
  pipe(
    Effect.forEach(clauses(sentence), isTaigendome, { concurrency: "unbounded" }),
    Effect.map(Arr.contains(true)),
  );

const leadOf = (match: RegExpExecArray): string => match.at(LAST) ?? "";

const firstLead = (sentence: string): string => {
  const match = FIRST_LEAD.exec(Str.trimStart(sentence));
  if (match === null) {
    return "";
  }
  return leadOf(match);
};

const isNounWithTopicParticle = (tokens: readonly Readonly<Token>[]): boolean => {
  const nounCount = pipe(
    Arr.findFirstIndex(tokens, (token) => token.pos !== NOUN),
    Option.getOrElse(() => NOT_FOUND),
  );
  const particles = Arr.drop(tokens, nounCount);
  return (
    nounCount >= MIN_NOUNS &&
    pipe(
      particles,
      Arr.every((token) => token.pos === "助詞"),
    ) &&
    pipe(
      Arr.takeRight(particles, LAST_TOKEN_COUNT),
      Arr.some((token) => token.pos_detail_1 === TOPIC_PARTICLE),
    )
  );
};

const isShortTopicLead = (sentence: string): Effect.Effect<boolean> => {
  const unquoted = Str.replaceAll(QUOTED, QUOTED_STANDIN)(sentence);
  return Effect.map(contentTokens(firstLead(unquoted)), isNounWithTopicParticle);
};

/** @hime5 textlint-rule-preset-ja.no-taigendome.checks */
const CHECKS = [
  { message: TAIGENDOME_MESSAGE, test: containsTaigendome, slideOnly: false },
  { message: TOPIC_MESSAGE, test: isShortTopicLead, slideOnly: true },
] as const;

const matchedRanges = (ranges: readonly Range[], results: readonly boolean[]): readonly Range[] =>
  pipe(
    Arr.zip(ranges, results),
    Arr.filter(([, found]) => found),
    Arr.map(([range]) => range),
  );

const findingsOf =
  (text: string, ranges: readonly Range[]) =>
  ({ message, test }: Check): Effect.Effect<readonly Finding[]> => {
    const tested = Effect.forEach(ranges, (range) => test(Str.slice(...range)(text)), {
      concurrency: "unbounded",
    });
    return pipe(
      tested,
      Effect.map((results) =>
        Arr.map(matchedRanges(ranges, results), (range): Finding => ({ message, range })),
      ),
    );
  };

const findings = (text: string, checks: readonly Check[]): Effect.Effect<readonly Finding[]> => {
  const perCheck = findingsOf(text, sentenceRanges(text));
  return pipe(
    Effect.forEach(checks, perCheck, { concurrency: "unbounded" }),
    Effect.map(Arr.flatten),
  );
};

const offsetIn = (source: string, text: string): number =>
  pipe(
    Str.indexOf(text)(source),
    Option.getOrElse(() => NO_OFFSET),
  );

const isCitation = (node: TxtNode): boolean =>
  pipe(
    Option.fromNullishOr(node.parent),
    Option.exists((parent: TxtNode) => QUOTED_BY.has(parent.type) || isCitation(parent)),
  );

/** @hime5 textlint-rule-preset-ja.no-taigendome.rule */
export const noTaigendome: TextlintRuleModule = (context) => {
  const { Syntax, RuleError, report, getSource, locator } = context;
  const filePath = context.getFilePath() ?? "";
  const inJsx = pipe(
    JSX_EXTENSIONS,
    Arr.some((ext) => Str.endsWith(ext)(filePath)),
  );
  const checks = pipe(
    CHECKS,
    Arr.filter(({ slideOnly }) => inJsx || !slideOnly),
  );

  const check = (node: TxtNode, text: string, offset: number): Promise<void> => {
    const reportAll = (found: readonly Finding[]): void => {
      for (const { message, range } of found) {
        const [start, end] = range;
        report(
          node,
          new RuleError(message, { padding: locator.range([start + offset, end + offset]) }),
        );
      }
    };
    return findings(text, checks).pipe(Effect.map(reportAll), Effect.runPromise);
  };

  return {
    [Syntax.Paragraph]: (node): Promise<void> => {
      if (isCitation(node)) {
        return Promise.resolve();
      }
      return check(node, proseOf(getSource(node), node), NO_OFFSET);
    },
    [Syntax.Header]: (node) => check(node, proseOf(getSource(node), node), NO_OFFSET),
    [Syntax.Str]: (node): Promise<void> => {
      if (inJsx && !isCitation(node)) {
        return check(node, node.value, offsetIn(getSource(node), node.value));
      }
      return Promise.resolve();
    },
  };
};
