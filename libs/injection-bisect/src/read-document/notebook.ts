import {
  isCode,
  isDisplayData,
  isError,
  isExecuteResult,
  isMarkdown,
  isStream,
} from "@jupyterlab/nbformat";
import type {
  ICell,
  IDisplayData,
  IExecuteResult,
  INotebookContent,
  IOutput,
  MultilineString,
} from "@jupyterlab/nbformat";
import { Effect, Match, Option, Predicate, Result, Schema, Array as Arr, pipe } from "effect";

import type { Document, Reader } from "#/document/index.ts";
import { htmlParser, readErrorOf } from "#/document/index.ts";

/** Recognizes Jupyter notebook content by its format version and its list of cells. */
const isNotebook = (value: unknown): value is INotebookContent =>
  Predicate.hasProperty(value, "nbformat") &&
  Predicate.hasProperty(value, "cells") &&
  Arr.isArray(value.cells);

/** Schema that parses JSON text into Jupyter notebook content. */
const NotebookFromJson = Schema.fromJsonString(Schema.declare(isNotebook));

/** Parses notebook JSON as an Effect that fails when the text is not a notebook. */
const decodeNotebook = Schema.decodeUnknownEffect(NotebookFromJson);

/**
 * Parses notebook JSON into a result, so a reader can tell without failing whether bytes hold a
 * notebook.
 */
const notebookResultOf = Schema.decodeUnknownResult(NotebookFromJson);

/**
 * Code language assumed for cells when the notebook metadata names none.
 * @hime5 injection-bisect.notebook.default-language
 */
const DEFAULT_LANGUAGE = "python";

/**
 * MIME types of cell outputs that carry readable text, each with the fence language it is shown
 * under.
 * @hime5 injection-bisect.notebook.output-types
 */
const OUTPUT_TYPES = [
  ["text/plain", "output"],
  ["text/markdown", "output"],
  ["text/html", htmlParser.format],
] as const;

/**
 * Turns notebook bytes into UTF-8 text before they are parsed.
 * @hime5 injection-bisect.notebook.decoder
 */
const decoder = new TextDecoder();

/** Recognizes notebook text stored as one string or as an array of strings. */
const isLines = (value: unknown): value is MultilineString =>
  Predicate.isString(value) ||
  (Arr.isArray(value) &&
    pipe(
      value,
      Arr.every((line) => Predicate.isString(line)),
    ));

/** Puts notebook text that may be split across lines back into one string. */
const joined = (lines: MultilineString): string => pipe([lines].flat(), Arr.join(""));

/** Wraps text in a Markdown code fence labeled with a language. */
const fenced =
  (language: string) =>
  (lines: MultilineString): string =>
    `\`\`\`${language}\n${joined(lines)}\n\`\`\``;

/** Fenced texts of the readable MIME types in a display or execute result output. */
const mimeText = ({ data }: IDisplayData | IExecuteResult): readonly string[] =>
  pipe(
    OUTPUT_TYPES,
    Arr.flatMap(([type, language]) =>
      Option.liftPredicate(data[type], isLines).pipe(Option.map(fenced(language)), Option.toArray),
    ),
  );

/** Fenced texts a cell output shows: streams, errors and rich results. */
const outputText = (output: IOutput): readonly string[] =>
  Match.value(output).pipe(
    Match.when(isStream, ({ text }) => [fenced("output")(text)]),
    Match.when(isError, ({ ename, evalue }) => [fenced("output")(`${ename}: ${evalue}`)]),
    Match.when(isExecuteResult, mimeText),
    Match.when(isDisplayData, mimeText),
    Match.orElse(() => []),
  );

/**
 * Markdown for one cell: Markdown cells as written, code cells fenced with their outputs, other
 * cells fenced as output.
 */
const cellText =
  (language: string) =>
  (cell: ICell): readonly string[] => {
    if (isMarkdown(cell)) {
      return [joined(cell.source)];
    }
    if (isCode(cell)) {
      return [fenced(language)(cell.source), ...pipe(cell.outputs, Arr.flatMap(outputText))];
    }
    return [fenced("output")(cell.source)];
  };

/** Code language a notebook declares, or Python when it declares none. */
const languageOf = ({ metadata }: INotebookContent): string =>
  Option.fromNullishOr(metadata.language_info).pipe(
    Option.map(({ name }) => name),
    Option.getOrElse(() => DEFAULT_LANGUAGE),
  );

/** Renders a whole notebook as Markdown, cell after cell. */
const markdownOf = (notebook: INotebookContent): string => {
  const textOfCell = cellText(languageOf(notebook));
  return pipe(notebook.cells, Arr.flatMap(textOfCell), Arr.join("\n\n"));
};

/**
 * Reads a Jupyter notebook into Markdown so that hidden instructions in cells and outputs can be
 * checked.
 * @hime5 injection-bisect.notebook.reader
 */
export const notebookReader: Reader = {
  format: "ipynb",
  extensions: [".ipynb"],
  accepts: (bytes) => Result.isSuccess(notebookResultOf(decoder.decode(bytes))),
  read: (bytes) =>
    decodeNotebook(decoder.decode(bytes)).pipe(
      Effect.flatMap((notebook) =>
        Effect.try({
          try: (): Document => ({ text: markdownOf(notebook), format: "markdown" }),
          catch: readErrorOf,
        }),
      ),
      Effect.mapError(readErrorOf),
    ),
};
