import { Array as Arr, Effect, Option, Predicate, pipe } from "effect";
import { DocumentValidator, URI } from "langium";
import type { LangiumDocument } from "langium";
import type { Diagnostic } from "vscode-languageserver";

import type { Song } from "#/song/index.ts";
import { isSong } from "#generated/langium/ast.ts";
import type { Song as SongNode } from "#generated/langium/ast.ts";

import { compileSong } from "./compile.ts";
import { createFumxServices } from "./fumx-module.ts";
import type { FumxServices } from "./fumx-module.ts";
import { emptyOutline, outlineOf } from "./outline.ts";
import type { Outline } from "./outline.ts";
import type { From } from "./problem.ts";
import { importedUriOf } from "./scope.ts";

/**
 * Offset that turns zero-based diagnostic positions into one-based lines and columns.
 * @hime5 fumx.read-song.first
 */
const FIRST = 1;

/**
 * LSP severity code of an error diagnostic, the only kind reported as an issue.
 * @hime5 fumx.read-song.error-severity
 */
const ERROR = 1;

/**
 * Build options that skip later checks once lexing or parsing fails, so a broken file reports only
 * its syntax errors.
 * @hime5 fumx.read-song.validation
 */
const VALIDATION = {
  stopAfterLexingErrors: true,
  stopAfterParsingErrors: true,
};

/** An error found while reading a song, with the file, one-based position, offsets and message. */
export interface SourceIssue {
  readonly path: string;
  readonly line: number;
  readonly column: number;
  readonly start: number;
  readonly end: number;
  readonly message: string;
}

/**
 * Result of reading a song: either the compiled song or the errors that stopped it, each with an
 * outline of the source.
 */
export type SongSource =
  | {
      readonly status: "invalid";
      readonly issues: readonly SourceIssue[];
      readonly outline: Outline;
    }
  | { readonly status: "valid"; readonly song: Song; readonly outline: Outline };

/** Entry file of a song and how to load the text of it and of every file it imports. */
export interface SongFiles<Failure> {
  readonly path: string;
  readonly read: (path: string) => Effect.Effect<string, Failure>;
}

/** Plain text of a diagnostic message, which LSP allows to be markup. */
const messageOf: From<Diagnostic["message"], string> = (message) => {
  if (Predicate.isString(message)) {
    return message;
  }
  return message.value;
};

/** Loads a file by path, giving nothing when it cannot be read. */
type Reader = From<string, Effect.Effect<Option.Option<string>>>;

/**
 * Loads a song document and, one at a time, every file it imports into the Langium workspace,
 * skipping files already loaded or unreadable.
 */
const loader: From<FumxServices, From<Reader, From<URI, Effect.Effect<void>>>> =
  (services) => (read) => {
    const { LangiumDocuments, LangiumDocumentFactory } = services.shared.workspace;
    const load: From<URI, Effect.Effect<void>> = (uri) =>
      Effect.gen(function* loadDocument() {
        if (LangiumDocuments.hasDocument(uri)) {
          return;
        }
        const text = yield* read(uri.fsPath);
        if (Option.isNone(text)) {
          return;
        }
        const document = LangiumDocumentFactory.fromString<SongNode>(text.value, uri);
        LangiumDocuments.addDocument(document);
        yield* Effect.forEach(
          document.parseResult.value.imports,
          (node) => load(importedUriOf(node)),
          { concurrency: 1, discard: true },
        );
      });
    return load;
  };

/** Tells whether a diagnostic comes from the parser rather than from a validation check. */
const isParsingError = (diagnostic: Diagnostic): boolean =>
  Predicate.hasProperty(diagnostic.data, "code") &&
  diagnostic.data.code === DocumentValidator.ParsingError;

/**
 * Treats parser diagnostics starting at the same place as duplicates, since the parser can report
 * one mistake several times.
 */
const sameSyntaxError = (one: Diagnostic, other: Diagnostic): boolean =>
  isParsingError(one) &&
  isParsingError(other) &&
  one.range.start.line === other.range.start.line &&
  one.range.start.character === other.range.start.character;

/** Turns the error diagnostics of one document into issues, dropping duplicate syntax errors. */
const issuesOf: From<LangiumDocument, readonly SourceIssue[]> = (document) =>
  pipe(
    document.diagnostics ?? [],
    Arr.filter((diagnostic) => diagnostic.severity === ERROR),
    Arr.dedupeWith(sameSyntaxError),
    Arr.map((diagnostic) => ({
      path: document.uri.fsPath,
      line: diagnostic.range.start.line + FIRST,
      column: diagnostic.range.start.character + FIRST,
      start: document.textDocument.offsetAt(diagnostic.range.start),
      end: document.textDocument.offsetAt(diagnostic.range.end),
      message: messageOf(diagnostic.message),
    })),
  );

/**
 * Validates every loaded document and gives the compiled entry song, or the issues found, with its
 * outline.
 */
const builtOf: From<FumxServices, From<URI, Effect.Effect<SongSource>>> = (services) => (entry) =>
  Effect.gen(function* build() {
    const { workspace } = services.shared;
    const documents = workspace.LangiumDocuments.all.toArray();
    yield* Effect.promise(() =>
      workspace.DocumentBuilder.build(documents, { validation: VALIDATION }),
    );
    const files = pipe(
      documents,
      Arr.map((document) => document.uri.fsPath),
    );
    const root = pipe(
      Option.fromNullishOr(workspace.LangiumDocuments.getDocument(entry)),
      Option.map((document) => document.parseResult.value),
      Option.filter(isSong),
    );
    const outline = pipe(
      root,
      Option.map(outlineOf(files)),
      Option.getOrElse(() => ({ ...emptyOutline, files })),
    );
    const issues = pipe(documents, Arr.flatMap(issuesOf));
    if (Arr.isReadonlyArrayNonEmpty(issues)) {
      return { status: "invalid", issues, outline };
    }
    return Option.match(root, {
      onNone: (): SongSource => ({ status: "invalid", issues: [], outline }),
      onSome: (song): SongSource => ({ status: "valid", song: compileSong(song).value, outline }),
    });
  });

/**
 * Reads a fumx song and its imports through the given file access and gives either the compiled
 * song or its errors.
 */
export const readSong = Effect.fnUntraced(function* read<Failure>(
  files: SongFiles<Failure>,
): Effect.fn.Return<SongSource> {
  const services = createFumxServices();
  const entry = URI.file(files.path);
  yield* loader(services)((path) => Effect.option(files.read(path)))(entry);
  if (!services.shared.workspace.LangiumDocuments.hasDocument(entry)) {
    return {
      status: "invalid",
      issues: [
        {
          path: files.path,
          line: FIRST,
          column: FIRST,
          start: 0,
          end: 0,
          message: "ファイルを読めません",
        },
      ],
      outline: emptyOutline,
    };
  }
  return yield* builtOf(services)(entry);
});
