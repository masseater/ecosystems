import { Array as Arr, Effect, Match, Option, pipe } from "effect";

import { DocumentError } from "#/document/index.ts";

import { highlightable } from "./highlight.ts";
import type { Block } from "./lines.ts";

type Code = Extract<Block, { readonly type: "code" }>;

/** @hime5 calduren.site.code-languages.uncolored */
const UNCOLORED: readonly string[] = ["mermaid", "text"];

const codeBlocksOf = (blocks: readonly Block[]): readonly Code[] =>
  pipe(
    blocks,
    Arr.flatMap((block) =>
      Match.value(block).pipe(
        Match.discriminatorsExhaustive("type")({
          code: (code): readonly Code[] => [code],
          list: (list): readonly Code[] => pipe(list.items, Arr.flatMap(codeBlocksOf)),
          quote: (quote): readonly Code[] => codeBlocksOf(quote.children),
          callout: (callout): readonly Code[] => codeBlocksOf(callout.children),
          heading: (): readonly Code[] => [],
          paragraph: (): readonly Code[] => [],
          table: (): readonly Code[] => [],
          hr: (): readonly Code[] => [],
        }),
      ),
    ),
  );

const accepted = (lang: string): boolean =>
  Arr.contains(UNCOLORED, lang) || Arr.contains(highlightable(), lang);

const reasonOf = (source: string, lang: string): string => {
  if (lang === "") {
    return `${source} has a code block without a language, so it cannot be highlighted. Name the language after the opening fence, or write text there for a block that is not code.`;
  }
  return `${source} has a code block in ${lang}, which cannot be highlighted. Use one of ${Arr.join(highlightable(), ", ")}, or write text there to show the block without colors.`;
};

/** @internal */
export const requireLanguages = Effect.fn(function* requireLanguages(
  source: string,
  blocks: readonly Block[],
) {
  const refused = pipe(
    codeBlocksOf(blocks),
    Arr.findFirst((code) => !accepted(code.lang)),
  );
  if (Option.isSome(refused)) {
    return yield* DocumentError.make({ reason: reasonOf(source, refused.value.lang) });
  }
  return blocks;
});
