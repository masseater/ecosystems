import type { TxtNode } from "@textlint/ast-node-types";
import type { TextlintRuleContext } from "@textlint/types";
import { Array as Arr, Effect, flow, pipe } from "effect";

import { getTokenizer } from "#/morphemes/index.ts";
import type { Tokenizer } from "#/morphemes/index.ts";

import { tokenized } from "./sentences.ts";
import type { Sentence, TokenizedSentence } from "./sentences.ts";

const reportingOf =
  (
    { RuleError, report, locator }: TextlintRuleContext,
    messagesOf: (sentence: TokenizedSentence) => readonly string[],
  ) =>
  (node: TxtNode, sentences: readonly Sentence[]): Effect.Effect<void> => {
    if (!Arr.isReadonlyArrayNonEmpty(sentences)) {
      return Effect.void;
    }
    const reportAll = (tokenizer: Tokenizer): void => {
      for (const sentence of pipe(sentences, Arr.map(tokenized(tokenizer)))) {
        for (const message of messagesOf(sentence)) {
          report(node, new RuleError(message, { padding: locator.range(sentence.range) }));
        }
      }
    };
    return Effect.promise(getTokenizer).pipe(Effect.map(reportAll));
  };

export const reporterOf = flow(reportingOf, (reporting) => flow(reporting, Effect.runPromise));
