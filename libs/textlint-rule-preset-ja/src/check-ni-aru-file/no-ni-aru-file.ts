import type { TxtNode } from "@textlint/ast-node-types";
import type { TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import { sentenceRanges } from "#/lib/index.ts";
import type { Range } from "#/lib/index.ts";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.extensions File extensions that make a word read as a file name. */
const EXTENSIONS =
  "md|mdx|ts|tsx|js|jsx|mjs|cjs|json|jsonc|yaml|yml|toml|rs|css|html|txt|sh|typ|cs|lock|sql|svg|xml|csv|ini|env";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.file-name Pattern of a file name or path with a known extension. */
const FILE_NAME = `[\\w@.~/-]*[\\w-]\\.(?:${EXTENSIONS})(?![\\w-])`;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.link-ref Pattern of a Markdown link to a local file. */
const LINK_REF = `\\[[^\\]]*\\]\\((?![a-z][a-z0-9+.-]*:)[^)\\s#]*\\.(?:${EXTENSIONS})(?:#[^)\\s]*)?(?:\\s[^)]*)?\\)`;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.code-ref Pattern of a file name written as inline code. */
const CODE_REF = `\`${FILE_NAME}\``;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.bare-ref Pattern of a file name written as plain text. */
const BARE_REF = `(?<![\\w/.~-])${FILE_NAME}`;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.ref Pattern of a reference to a file in any of its written forms. */
const REF = `(?:${LINK_REF}|${CODE_REF}|${BARE_REF})`;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.located Recognizes a sentence ending in にある, which states where something is. */
const LOCATED = /\s*にあ(?:る|ります)$/u;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.located-at-ref Recognizes a sentence ending in a file reference followed by にある. */
const LOCATED_AT_REF = new RegExp(`${REF}${LOCATED.source}`, "iu");

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.ref-chain Finds a list of file references joined by commas or と at the end of a clause. */
const REF_CHAIN = new RegExp(`(?:${REF}\\s*[、と]\\s*)+$`, "iu");

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.any-ref-test Recognizes any file reference in a text. */
const ANY_REF_TEST = new RegExp(REF, "iu");

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.trailing-symbols Finds punctuation at the end of a sentence, which is dropped before matching. */
const TRAILING_SYMBOLS = /[\s。．.！!？?」』）)】]+$/u;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.code-span Finds inline code, whose text is not prose. */
const CODE_SPAN = /`[^`]*`/gu;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.link-destination Finds the destination of a Markdown link, which is not prose. */
const LINK_DESTINATION = /\]\([^)]*\)/gu;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.topic Recognizes the topic particle は, which makes the sentence state where a topic lives. */
const TOPIC = /は/u;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.clause-break Separates clauses of a sentence. */
const CLAUSE_BREAK = /、/u;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.no-offset Offset where a sentence begins. */
const NO_OFFSET = 0;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.message Asks to state with a verb what a file does for the topic instead of saying the topic is in it. */
const MESSAGE =
  "内容の置き場所を「〜は〜にある」と書くのは不自然な日本語です。「〜は [ファイル] に書いてある」「〜は [ファイル] を読む」のように、動詞で書き直してください。";

const hasTopic = (head: string): boolean =>
  pipe(head, Str.replaceAll(LINK_DESTINATION, "]"), Str.replaceAll(CODE_SPAN, ""), (rest) =>
    TOPIC.test(rest),
  );

const lastClause = (head: string): string =>
  pipe(
    Str.split(Str.replace(REF_CHAIN, "")(head), CLAUSE_BREAK),
    Arr.filter((clause) => Str.isNonEmpty(Str.trim(clause))),
    Arr.last,
    Option.getOrElse(() => head),
  );

const isLocatedAtFile = (sentence: string): boolean => {
  const trimmed = Str.replace(TRAILING_SYMBOLS, "")(sentence);
  const found = LOCATED_AT_REF.exec(trimmed);
  if (found === null) {
    return false;
  }
  const clause = lastClause(Str.slice(NO_OFFSET, found.index)(trimmed));
  return hasTopic(clause) && !ANY_REF_TEST.test(clause);
};

const violations = (text: string): readonly Range[] =>
  Arr.filter(sentenceRanges(text), (range) => isLocatedAtFile(Str.slice(...range)(text)));

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.rule Rule that flags sentences saying content is in a file, which read unnaturally in Japanese. */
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
