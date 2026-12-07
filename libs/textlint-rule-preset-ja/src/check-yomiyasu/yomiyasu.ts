import type { TxtNode } from "@textlint/ast-node-types";
import type { TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import { lintText } from "#upstream/lint.ts";
import type { Finding } from "#upstream/lint.ts";

const LINE_BREAK = /\r\n|\r|\n/gu;
const FIRST_LINE = 1;
const DOCUMENT_START = 0;
const LIST_SHAPED = /(?:^|[\\/])(?:README(?:\.[^\\/]*)?|usecases[\\/].+)$/iu;
const LIST_SHAPED_SKIPPED_RULES: ReadonlySet<string> = new Set(["excess_list"]);
const LINK_ONLY_ITEM = /^[ \t]*[-*+][ \t]+(?:<[^>\s]+>|\[[^\]\n]*\]\([^)\s]+\))[ \t]*$/gmu;
const NOTHING = "";

const withoutLinkLists = Str.replaceAll(LINK_ONLY_ITEM, NOTHING);

const breakLength = (found: RegExpMatchArray): number =>
  pipe(
    Arr.head(found),
    Option.map(Str.length),
    Option.getOrElse(() => DOCUMENT_START),
  );

const nextLineStart = (found: RegExpMatchArray): number =>
  (found.index ?? DOCUMENT_START) + breakLength(found);

const lineStarts = (text: string): readonly number[] => [
  DOCUMENT_START,
  ...Arr.map(Arr.fromIterable(Str.matchAll(LINE_BREAK)(text)), nextLineStart),
];

const startOf = (starts: readonly number[], line: number): number =>
  pipe(
    Arr.get(starts, line - FIRST_LINE),
    Option.getOrElse(() => DOCUMENT_START),
  );

/** @internal */
export const findingsOf =
  (filePath: string) =>
  (text: string): readonly Finding[] => {
    const listShaped = LIST_SHAPED.test(filePath);
    return Arr.filter(
      lintText(withoutLinkLists(text)),
      (finding) => !(listShaped && LIST_SHAPED_SKIPPED_RULES.has(finding.rule)),
    );
  };

const DOCUMENT = /\.(?:md|mdx|markdown|txt)$/iu;

const isDocument = (filePath: string): boolean => Str.isEmpty(filePath) || DOCUMENT.test(filePath);

export const yomiyasu: TextlintRuleModule = (context) => {
  const { Syntax, RuleError, report, getSource, getFilePath, locator } = context;
  const filePath = getFilePath() ?? "";
  const reportIn = (node: TxtNode): void => {
    const text = getSource(node);
    const starts = lineStarts(text);
    for (const finding of findingsOf(filePath)(text)) {
      const padding = locator.at(startOf(starts, finding.line));
      const message = `${finding.rule}: ${finding.message}（${finding.snippet}）`;
      report(node, new RuleError(message, { padding }));
    }
  };
  if (isDocument(filePath)) {
    return { [Syntax.Document]: reportIn };
  }
  return { [Syntax.Str]: reportIn };
};
