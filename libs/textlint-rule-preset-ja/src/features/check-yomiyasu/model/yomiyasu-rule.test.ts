import type { TxtDocumentNode } from "@textlint/ast-node-types";
import { TextlintKernelDescriptor } from "@textlint/kernel";
import type {
  TextlintMessage,
  TextlintPluginCreator,
  TextlintPluginPostProcessResult,
  TextlintPluginProcessor,
} from "@textlint/types";
import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";
import { createLinter } from "textlint";
import { loadBuiltinPlugins } from "textlint/lib/src/loader/TextlintrcLoader.js";
import { describe, expect, it } from "vite-plus/test";

import { yomiyasu } from "./yomiyasu.ts";

const LITERAL = "ci-chat-input rounded-10";
const CODE = `const card = {\n  className:\n    "${LITERAL}",\n};\n`;
const COLON_LINE = "手順は次のとおりです：\n\n- 一つ目を書く\n";
const DOCUMENT_START = 0;
const LITERAL_LINE = 3;
const LITERAL_COLUMN = 5;

const literalDocument = (text: string): TxtDocumentNode => {
  const start = pipe(
    Str.indexOf(LITERAL)(text),
    Option.getOrElse(() => DOCUMENT_START),
  );
  const loc = {
    start: { line: LITERAL_LINE, column: LITERAL_COLUMN },
    end: { line: LITERAL_LINE, column: LITERAL_COLUMN + Str.length(LITERAL) },
  };
  const range: readonly [number, number] = [start, start + Str.length(LITERAL)];
  const literal = { type: "Str" as const, raw: LITERAL, value: LITERAL, range, loc };
  const whole: readonly [number, number] = [DOCUMENT_START, Str.length(text)];
  return { type: "Document", raw: text, range: whole, loc, children: [literal] };
};

const handlers = {
  preProcess: literalDocument,
  postProcess: (
    messages: readonly TextlintMessage[],
    filePath?: string,
  ): TextlintPluginPostProcessResult => ({ messages: [...messages], filePath: filePath ?? "" }),
};

class SourceProcessor {
  public readonly extensions = [".ts"];
  public readonly handlers = handlers;

  public availableExtensions(): string[] {
    return [...this.extensions];
  }

  public processor(): ReturnType<TextlintPluginProcessor["processor"]> {
    return this.handlers;
  }
}

const source: TextlintPluginCreator = { Processor: SourceProcessor };

const messagesIn = (text: string, filePath: string): Effect.Effect<readonly string[]> =>
  Effect.promise(loadBuiltinPlugins).pipe(
    Effect.map((builtIn) =>
      createLinter({
        descriptor: new TextlintKernelDescriptor({
          rules: [{ ruleId: "yomiyasu", rule: yomiyasu, options: true }],
          filterRules: [],
          plugins: [
            ...(builtIn.toKernelOptions().plugins ?? []),
            { pluginId: "source", plugin: source },
          ],
        }),
      }),
    ),
    Effect.flatMap((linter) => Effect.promise(() => linter.lintText(text, filePath))),
    Effect.map((result) =>
      pipe(
        result.messages,
        Arr.map((message) => message.message),
      ),
    ),
  );

const check = <Value>(found: Effect.Effect<Value>, assert: (value: Value) => void): Promise<void> =>
  Effect.runPromise(found.pipe(Effect.map(assert)));

describe("yomiyasu in source files", () => {
  it("reads only the text nodes of a source file, not the code around them", () =>
    check(messagesIn(CODE, "card.ts"), (messages) => {
      expect(messages).toStrictEqual([]);
    }));

  it("still reads a whole Markdown document", () =>
    check(messagesIn(COLON_LINE, "doc.md"), (messages) => {
      expect(messages).toStrictEqual([expect.stringContaining("trailing_colon")]);
    }));
});
