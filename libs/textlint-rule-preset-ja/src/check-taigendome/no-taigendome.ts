import type { TxtNode } from "@textlint/ast-node-types";
import type { TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";

import { sentenceRanges } from "#/lib/index.ts";
import type { Range } from "#/lib/index.ts";
import { tokenize } from "#/morphemes/index.ts";
import type { Morpheme } from "#/morphemes/index.ts";

/**
 * Recognizes a Japanese comma, which splits a sentence into clauses.
 * @hime5 textlint-rule-preset-ja.no-taigendome.comma
 */
const COMMA = /[、，]/u;

/**
 * Finds a parenthesized aside, whose text is not a clause of its own.
 * @hime5 textlint-rule-preset-ja.no-taigendome.parentheses
 */
const PARENTHESES = /[(（](?<inner>[^()（）]*)[)）]/gu;

/**
 * Finds the destination of a Markdown link, which is not prose.
 * @hime5 textlint-rule-preset-ja.no-taigendome.link-destination
 */
const LINK_DESTINATION = /\]\((?:<[^<>]*>|[^()\s]*(?:\([^()\s]*\)[^()\s]*)*)(?:\)|$)/gu;

/**
 * Node type of a footnote definition, whose text is a citation.
 * @hime5 textlint-rule-preset-ja.no-taigendome.footnote-definition-type
 */
const FOOTNOTE_DEFINITION_TYPE = "footnoteDefinition";

/**
 * Finds a footnote reference, which is not prose.
 * @hime5 textlint-rule-preset-ja.no-taigendome.footnote-reference
 */
const FOOTNOTE_REFERENCE = /\[\^[^\]]*\]/gu;

/**
 * Finds quoted titles and speech, whose wording belongs to someone else.
 * @hime5 textlint-rule-preset-ja.no-taigendome.quoted
 */
const QUOTED = /『[^』]*』|「[^」]*」/gu;

/**
 * Noun that stands in for a quotation while a sentence is analyzed.
 * @hime5 textlint-rule-preset-ja.no-taigendome.quoted-standin
 */
const QUOTED_STANDIN = "『作品』";

/**
 * Finds punctuation and markup at the end of a clause, which is not its last word.
 * @hime5 textlint-rule-preset-ja.no-taigendome.trailing-symbols
 */
const TRAILING_SYMBOLS = /[\s。．.！!？?」』\]】:：*_`~"'〜…-]+$/u;

/**
 * Recognizes a clause that ends with a comma and so goes on.
 * @hime5 textlint-rule-preset-ja.no-taigendome.continued
 */
const CONTINUED = /[、，]$/u;

/**
 * Reads the part of a sentence before its first comma.
 * @hime5 textlint-rule-preset-ja.no-taigendome.first-lead
 */
const FIRST_LEAD = /^(?<lead>[^、，]*)[、，]/u;

/**
 * Recognizes slides written in JSX, where the topic-comma check also applies.
 * @hime5 textlint-rule-preset-ja.no-taigendome.jsx-file
 */
const JSX_FILE = /\.[jt]sx?$/u;

/**
 * Index of the last capture group of a match.
 * @hime5 textlint-rule-preset-ja.no-taigendome.last
 */
const LAST = -1;

/**
 * Index meaning no token was found.
 * @hime5 textlint-rule-preset-ja.no-taigendome.not-found
 */
const NOT_FOUND = -1;

/**
 * A clause is judged by its last word.
 * @hime5 textlint-rule-preset-ja.no-taigendome.last-token-count
 */
const LAST_TOKEN_COUNT = 1;

/**
 * Offset of a finding at the start of a sentence.
 * @hime5 textlint-rule-preset-ja.no-taigendome.no-offset
 */
const NO_OFFSET = 0;

/**
 * A topic lead needs at least one noun before its particle.
 * @hime5 textlint-rule-preset-ja.no-taigendome.min-nouns
 */
const MIN_NOUNS = 1;

/**
 * Part of speech of nouns.
 * @hime5 textlint-rule-preset-ja.no-taigendome.noun
 */
const NOUN = "名詞";

/**
 * Part of speech of particles such as は that mark a topic.
 * @hime5 textlint-rule-preset-ja.no-taigendome.topic-particle
 */
const TOPIC_PARTICLE = "係助詞";

/**
 * Noun subtype that cannot stand alone, such as こと, which does not end a clause as a noun.
 * @hime5 textlint-rule-preset-ja.no-taigendome.dependent
 */
const DEPENDENT = "非自立";

/**
 * Noun subtype that is the stem of an auxiliary verb, which does not end a clause as a noun.
 * @hime5 textlint-rule-preset-ja.no-taigendome.auxiliary-stem
 */
const AUXILIARY_STEM = "助動詞語幹";

/**
 * Node types whose text quotes someone else and is left alone.
 * @hime5 textlint-rule-preset-ja.no-taigendome.quoted-by
 */
const QUOTED_BY = new Set([FOOTNOTE_DEFINITION_TYPE, "BlockQuote"]);

/**
 * Asks for a sentence with a subject and predicate instead of comma-separated clauses ending in
 * nouns.
 * @hime5 textlint-rule-preset-ja.no-taigendome.taigendome-message
 */
const TAIGENDOME_MESSAGE =
  "読点で区切って名詞で終える「〜、〜(体言止め)」の形です。主語と述語のある文に書き直してください。";

/**
 * Asks to drop the comma right after a short topic.
 * @hime5 textlint-rule-preset-ja.no-taigendome.topic-message
 */
const TOPIC_MESSAGE =
  "短い主題の直後で読点を打つ変な区切りです。読点を外してください。たとえば「人は、」「OSSでは、」がこれに当たります。";

/** One word as the tokenizer reads it. */
type Token = Morpheme;

/** A message about a stretch of text. */
type Finding = Readonly<{ message: string; range: Range }>;

/** A message with the test that decides whether a sentence earns it. */
type Check = Readonly<{ message: string; test: (sentence: string) => Effect.Effect<boolean> }>;

/** Splits a text into words, leaving out symbols. */
const contentTokens = (text: string): Effect.Effect<readonly Token[]> =>
  pipe(
    Effect.promise(() => tokenize(text)),
    Effect.map(Arr.filter((token) => token.pos !== "記号")),
  );

/** Tells whether a clause is comma-separated and ends in a plain noun. */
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

/** Splits a sentence into clauses after removing references, links and quotations. */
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

/** Tells whether any clause of a sentence ends in a noun after a comma. */
const containsTaigendome = (sentence: string): Effect.Effect<boolean> =>
  pipe(
    Effect.forEach(clauses(sentence), isTaigendome, { concurrency: "unbounded" }),
    Effect.map(Arr.contains(true)),
  );

/** Reads the captured lead of a match. */
const leadOf = (match: RegExpExecArray): string => match.at(LAST) ?? "";

/** Reads the part of a sentence before its first comma. */
const firstLead = (sentence: string): string => {
  const match = FIRST_LEAD.exec(Str.trimStart(sentence));
  if (match === null) {
    return "";
  }
  return leadOf(match);
};

/** Tells whether words are nouns followed by a topic particle, such as 人は. */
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

/** Tells whether a sentence opens with a short topic followed by a comma. */
const isShortTopicLead = (sentence: string): Effect.Effect<boolean> => {
  const unquoted = Str.replaceAll(QUOTED, QUOTED_STANDIN)(sentence);
  return Effect.map(contentTokens(firstLead(unquoted)), isNounWithTopicParticle);
};

/**
 * Checks of the rule, with whether each applies only to slides.
 * @hime5 textlint-rule-preset-ja.no-taigendome.checks
 */
const CHECKS = [
  { message: TAIGENDOME_MESSAGE, test: containsTaigendome, slideOnly: false },
  { message: TOPIC_MESSAGE, test: isShortTopicLead, slideOnly: true },
] as const;

/** Keeps the sentence ranges a check flagged. */
const matchedRanges = (ranges: readonly Range[], results: readonly boolean[]): readonly Range[] =>
  pipe(
    Arr.zip(ranges, results),
    Arr.filter(([, found]) => found),
    Arr.map(([range]) => range),
  );

/** Runs one check on every sentence and reports the ones it flags. */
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

/** Runs every check on every sentence of a text. */
const findings = (text: string, checks: readonly Check[]): Effect.Effect<readonly Finding[]> => {
  const perCheck = findingsOf(text, sentenceRanges(text));
  return pipe(
    Effect.forEach(checks, perCheck, { concurrency: "unbounded" }),
    Effect.map(Arr.flatten),
  );
};

/** Tells whether a node sits in a quotation or footnote. */
const isCitation = (node: TxtNode): boolean =>
  pipe(
    Option.fromNullishOr(node.parent),
    Option.exists((parent: TxtNode) => QUOTED_BY.has(parent.type) || isCitation(parent)),
  );

/**
 * Rule that flags clauses ending in bare nouns after commas, which read as notes rather than
 * sentences.
 * @hime5 textlint-rule-preset-ja.no-taigendome.rule
 */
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
