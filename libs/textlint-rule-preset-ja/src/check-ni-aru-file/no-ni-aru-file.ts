import type { TxtNode } from "@textlint/ast-node-types";
import type { TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import { sentenceRanges } from "#/lib/index.ts";
import type { Range } from "#/lib/index.ts";

/**
 * File extensions that make a word read as a file name.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.extensions
 */
const EXTENSIONS =
  "md|mdx|ts|tsx|js|jsx|mjs|cjs|json|jsonc|yaml|yml|toml|rs|css|html|txt|sh|typ|cs|lock|sql|svg|xml|csv|ini|env";

/**
 * Pattern of a file name or path with a known extension.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.file-name
 */
const FILE_NAME = `[\\w@.~/-]*[\\w-]\\.(?:${EXTENSIONS})(?![\\w-])`;

/**
 * Pattern of a Markdown link to a local file.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.link-ref
 */
const LINK_REF = `\\[[^\\]]*\\]\\((?![a-z][a-z0-9+.-]*:)[^)\\s#]*\\.(?:${EXTENSIONS})(?:#[^)\\s]*)?(?:\\s[^)]*)?\\)`;

/**
 * Pattern of a file name written as inline code.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.code-ref
 */
const CODE_REF = `\`${FILE_NAME}\``;

/**
 * Pattern of a file name written as plain text.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.bare-ref
 */
const BARE_REF = `(?<![\\w/.~-])${FILE_NAME}`;

/**
 * Pattern of a reference to a file in any of its written forms.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.ref
 */
const REF = `(?:${LINK_REF}|${CODE_REF}|${BARE_REF})`;

/**
 * Recognizes a sentence ending in にある, which states where something is.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.located
 */
const LOCATED = /\s*にあ(?:る|ります)$/u;

/**
 * Recognizes a sentence ending in a file reference followed by にある.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.located-at-ref
 */
const LOCATED_AT_REF = new RegExp(`${REF}${LOCATED.source}`, "iu");

/**
 * Finds a list of file references joined by commas or と at the end of a clause.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.ref-chain
 */
const REF_CHAIN = new RegExp(`(?:${REF}\\s*[、と]\\s*)+$`, "iu");

/**
 * Recognizes any file reference in a text.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.any-ref-test
 */
const ANY_REF_TEST = new RegExp(REF, "iu");

/**
 * Finds punctuation at the end of a sentence, which is dropped before matching.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.trailing-symbols
 */
const TRAILING_SYMBOLS = /[\s。．.！!？?」』）)】]+$/u;

/**
 * Finds inline code, whose text is not prose.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.code-span
 */
const CODE_SPAN = /`[^`]*`/gu;

/**
 * Finds the destination of a Markdown link, which is not prose.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.link-destination
 */
const LINK_DESTINATION = /\]\([^)]*\)/gu;

/**
 * Recognizes the topic particle は, which makes the sentence state where a topic lives.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.topic
 */
const TOPIC = /は/u;

/**
 * Separates clauses of a sentence.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.clause-break
 */
const CLAUSE_BREAK = /、/u;

/**
 * Offset where a sentence begins.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.no-offset
 */
const NO_OFFSET = 0;

/**
 * Asks to state with a verb what a file does for the topic instead of saying the topic is in it.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.message
 */
const MESSAGE =
  "内容の置き場所を「〜は〜にある」と書くのは不自然な日本語です。「〜は [ファイル] に書いてある」「〜は [ファイル] を読む」のように、動詞で書き直してください。";

/** Tells whether a clause has a topic outside links and code. */
const hasTopic = (head: string): boolean =>
  pipe(head, Str.replaceAll(LINK_DESTINATION, "]"), Str.replaceAll(CODE_SPAN, ""), (rest) =>
    TOPIC.test(rest),
  );

/** Finds the clause just before the file references. */
const lastClause = (head: string): string =>
  pipe(
    Str.split(Str.replace(REF_CHAIN, "")(head), CLAUSE_BREAK),
    Arr.filter((clause) => Str.isNonEmpty(Str.trim(clause))),
    Arr.last,
    Option.getOrElse(() => head),
  );

/** Tells whether a sentence says its topic is in a file. */
const isLocatedAtFile = (sentence: string): boolean => {
  const trimmed = Str.replace(TRAILING_SYMBOLS, "")(sentence);
  const found = LOCATED_AT_REF.exec(trimmed);
  if (found === null) {
    return false;
  }
  const clause = lastClause(Str.slice(NO_OFFSET, found.index)(trimmed));
  return hasTopic(clause) && !ANY_REF_TEST.test(clause);
};

/** Lists the sentences of a text that say a topic is in a file. */
const violations = (text: string): readonly Range[] =>
  Arr.filter(sentenceRanges(text), (range) => isLocatedAtFile(Str.slice(...range)(text)));

/**
 * Rule that flags sentences saying content is in a file, which read unnaturally in Japanese.
 * @hime5 textlint-rule-preset-ja.no-ni-aru-file.rule
 */
export const noNiAruFile: TextlintRuleModule = (context) => {
  const { Syntax, RuleError, report, getSource, locator } = context;
  return {
    [Syntax.Paragraph]: (node: TxtNode): void => {
      const text = getSource(node);
      for (const [start, end] of violations(text)) {
        report(node, new RuleError(MESSAGE, { padding: locator.range([start, end]) }));
      }
    },
  };
};
