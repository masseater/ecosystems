import type { TxtNode } from "@textlint/ast-node-types";
import type { TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";

import { sentenceRanges } from "#/lib/index.ts";
import type { Range } from "#/lib/index.ts";
import { tokenize } from "#/morphemes/index.ts";
import type { Morpheme } from "#/morphemes/index.ts";

/** @hime5 textlint-rule-preset-ja.no-taigendome.comma Recognizes a Japanese comma, which splits a sentence into clauses. */
const COMMA = /[、，]/u;

/** @hime5 textlint-rule-preset-ja.no-taigendome.parentheses Finds a parenthesized aside, whose text is not a clause of its own. */
const PARENTHESES = /[(（](?<inner>[^()（）]*)[)）]/gu;

/** @hime5 textlint-rule-preset-ja.no-taigendome.link-destination Finds the destination of a Markdown link, which is not prose. */
const LINK_DESTINATION = /\]\((?:<[^<>]*>|[^()\s]*(?:\([^()\s]*\)[^()\s]*)*)(?:\)|$)/gu;

/** @hime5 textlint-rule-preset-ja.no-taigendome.footnote-definition-type Node type of a footnote definition, whose text is a citation. */
const FOOTNOTE_DEFINITION_TYPE = "footnoteDefinition";

/** @hime5 textlint-rule-preset-ja.no-taigendome.footnote-reference Finds a footnote reference, which is not prose. */
const FOOTNOTE_REFERENCE = /\[\^[^\]]*\]/gu;

/** @hime5 textlint-rule-preset-ja.no-taigendome.quoted Finds quoted titles and speech, whose wording belongs to someone else. */
const QUOTED = /『[^』]*』|「[^」]*」/gu;

/** @hime5 textlint-rule-preset-ja.no-taigendome.quoted-standin Noun that stands in for a quotation while a sentence is analyzed. */
const QUOTED_STANDIN = "『作品』";

/** @hime5 textlint-rule-preset-ja.no-taigendome.trailing-symbols Finds punctuation and markup at the end of a clause, which is not its last word. */
const TRAILING_SYMBOLS = /[\s。．.！!？?」』\]】:：*_`~"'〜…-]+$/u;

/** @hime5 textlint-rule-preset-ja.no-taigendome.continued Recognizes a clause that ends with a comma and so goes on. */
const CONTINUED = /[、，]$/u;

/** @hime5 textlint-rule-preset-ja.no-taigendome.first-lead Reads the part of a sentence before its first comma. */
const FIRST_LEAD = /^(?<lead>[^、，]*)[、，]/u;

/** @hime5 textlint-rule-preset-ja.no-taigendome.jsx-file Recognizes slides written in JSX, where the topic-comma check also applies. */
const JSX_FILE = /\.[jt]sx?$/u;

/** @hime5 textlint-rule-preset-ja.no-taigendome.last Index of the last capture group of a match. */
const LAST = -1;

/** @hime5 textlint-rule-preset-ja.no-taigendome.not-found Index meaning no token was found. */
const NOT_FOUND = -1;

/** @hime5 textlint-rule-preset-ja.no-taigendome.last-token-count A clause is judged by its last word. */
const LAST_TOKEN_COUNT = 1;

/** @hime5 textlint-rule-preset-ja.no-taigendome.no-offset Offset of a finding at the start of a sentence. */
const NO_OFFSET = 0;

/** @hime5 textlint-rule-preset-ja.no-taigendome.min-nouns A topic lead needs at least one noun before its particle. */
const MIN_NOUNS = 1;

/** @hime5 textlint-rule-preset-ja.no-taigendome.noun Part of speech of nouns. */
const NOUN = "名詞";

/** @hime5 textlint-rule-preset-ja.no-taigendome.topic-particle Part of speech of particles such as は that mark a topic. */
const TOPIC_PARTICLE = "係助詞";

/** @hime5 textlint-rule-preset-ja.no-taigendome.dependent Noun subtype that cannot stand alone, such as こと, which does not end a clause as a noun. */
const DEPENDENT = "非自立";

/** @hime5 textlint-rule-preset-ja.no-taigendome.auxiliary-stem Noun subtype that is the stem of an auxiliary verb, which does not end a clause as a noun. */
const AUXILIARY_STEM = "助動詞語幹";

/** @hime5 textlint-rule-preset-ja.no-taigendome.quoted-by Node types whose text quotes someone else and is left alone. */
const QUOTED_BY = new Set([FOOTNOTE_DEFINITION_TYPE, "BlockQuote"]);

/** @hime5 textlint-rule-preset-ja.no-taigendome.taigendome-message Asks for a sentence with a subject and predicate instead of comma-separated clauses ending in nouns. */
const TAIGENDOME_MESSAGE =
  "読点で区切って名詞で終える「〜、〜(体言止め)」の形です。主語と述語のある文に書き直してください。";

/** @hime5 textlint-rule-preset-ja.no-taigendome.topic-message Asks to drop the comma right after a short topic. */
const TOPIC_MESSAGE =
  "短い主題の直後で読点を打つ変な区切りです。読点を外してください。たとえば「人は、」「OSSでは、」がこれに当たります。";

type Token = Morpheme;

type Finding = Readonly<{ message: string; range: Range }>;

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

const clauses = (sentence: string): readonly string[] => {
  const text = pipe(
    sentence,
    Str.replaceAll(FOOTNOTE_REFERENCE, ""),
    Str.replaceAll(LINK_DESTINATION, "]"),
    Str.replaceAll(QUOTED, QUOTED_STANDIN),
  );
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

/** @hime5 textlint-rule-preset-ja.no-taigendome.checks Checks of the rule, with whether each applies only to slides. */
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

const isCitation = (node: TxtNode): boolean =>
  pipe(
    Option.fromNullishOr(node.parent),
    Option.exists((parent: TxtNode) => QUOTED_BY.has(parent.type) || isCitation(parent)),
  );

/** @hime5 textlint-rule-preset-ja.no-taigendome.rule Rule that flags clauses ending in bare nouns after commas, which read as notes rather than sentences. */
export const noTaigendome: TextlintRuleModule = (context) => {
  const { Syntax, RuleError, report, getSource, locator } = context;
  const inJsx = JSX_FILE.test(context.getFilePath() ?? "");
  const checks = pipe(
    CHECKS,
    Arr.filter(({ slideOnly }) => inJsx || !slideOnly),
  );

  const check = (node: TxtNode, text: string): Promise<void> => {
    const offset = pipe(
      Str.indexOf(text)(getSource(node)),
      Option.getOrElse(() => NO_OFFSET),
    );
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
      return check(node, getSource(node));
    },
    [Syntax.Header]: (node) => check(node, getSource(node)),
    [Syntax.Str]: (node): Promise<void> => {
      if (inJsx && !isCitation(node)) {
        return check(node, node.value);
      }
      return Promise.resolve();
    },
  };
};
