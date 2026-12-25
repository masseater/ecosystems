import type { TxtHeaderNode, TxtNode, TxtParagraphNode } from "@textlint/ast-node-types";
import type { TextlintRuleModule } from "@textlint/types";
import { Option, pipe } from "effect";

import { reporterOf } from "./report.ts";
import { blockSentences } from "./sentences.ts";
import type { Search, TokenizedSentence } from "./sentences.ts";

/** @hime5 textlint-rule-preset-ja.prose-rule.quoted-by */
const QUOTED_BY: ReadonlySet<string> = new Set(["BlockQuote", "footnoteDefinition"]);

/** @hime5 textlint-rule-preset-ja.prose-rule.whole */
const NOTHING_WHOLE: Search["whole"] = new Set();

/** @hime5 textlint-rule-preset-ja.prose-rule.prose-check */
interface ProseCheck extends Pick<Search, "sought"> {
  readonly messagesOf: (sentence: TokenizedSentence) => readonly string[];
}

const isQuoted = (node: TxtNode): boolean =>
  pipe(
    Option.fromNullishOr(node.parent),
    Option.exists((parent: TxtNode) => QUOTED_BY.has(parent.type) || isQuoted(parent)),
  );

export const proseRule =
  ({ sought, messagesOf }: ProseCheck): TextlintRuleModule =>
  (context) => {
    const { Syntax } = context;
    const report = reporterOf(context, messagesOf);
    const checkBlock = (node: TxtParagraphNode | TxtHeaderNode): Promise<void> => {
      if (isQuoted(node)) {
        return Promise.resolve();
      }
      return report(node, blockSentences({ whole: NOTHING_WHOLE, sought }, node));
    };
    return { [Syntax.Paragraph]: checkBlock, [Syntax.Header]: checkBlock };
  };
