import { NodeCompiler } from "@myriaddreamin/typst-ts-node-compiler";
import type {
  NodeTypstCompileResult,
  NodeTypstDocument,
} from "@myriaddreamin/typst-ts-node-compiler";
import { Array as Arr, Effect, Option, Schema, pipe } from "effect";

import { RenderError, failWith } from "#/errors.ts";
import type { Format, Rendered, Theme } from "#/figure/index.ts";

/**
 * Turns the SVG text from Typst into bytes, so every format renders to the same byte output.
 * @hime5 tako.render.encoder
 */
const encoder = new TextEncoder();

/**
 * Runs file mounts one by one, since the Typst compiler is not safe to call concurrently.
 * @hime5 tako.render.sequential
 */
const SEQUENTIAL = { concurrency: 1 } as const;

/**
 * File placed into the Typst compiler's virtual file system before compiling, such as data a figure
 * reads.
 */
export interface Mounted {
  readonly path: string;
  readonly content: Uint8Array;
}

/**
 * Everything needed to compile one figure: its file and project root, theme, output format and
 * extra files.
 */
export interface CompileRequest {
  readonly file: string;
  readonly root: string;
  readonly theme: Theme;
  readonly format: Format;
  readonly mounted: readonly Mounted[];
}

/** Shape of the diagnostics Typst returns on failure, each with a path and a message. */
const Diagnostics = Schema.Array(Schema.Struct({ path: Schema.String, message: Schema.String }));

/**
 * Exports a compiled Typst document in each supported output format.
 * @hime5 tako.render.renderers
 */
const renderers: Readonly<
  Record<Format, (compiler: NodeCompiler, document: NodeTypstDocument) => Rendered>
> = {
  svg: (compiler, document) => encoder.encode(compiler.svg(document)),
  pdf: (compiler, document) => compiler.pdf(document),
};

/** Formats Typst diagnostics as one line per problem, or empty text if they cannot be read. */
const describeFailure = (raw: readonly unknown[]): string =>
  pipe(
    Schema.decodeUnknownOption(Diagnostics)(raw),
    Option.getOrElse(() => []),
    Arr.map((diagnostic) => `${diagnostic.path}: ${diagnostic.message}`),
    Arr.join("\n"),
  );

/** Collects the diagnostics of a failed compilation as readable text. */
const diagnosticsOf = (compiler: NodeCompiler, compiled: NodeTypstCompileResult): string =>
  pipe(
    Option.fromNullishOr(compiled.takeDiagnostics()),
    Option.map((error): readonly unknown[] => compiler.fetchDiagnostics(error)),
    Option.match({ onNone: () => "", onSome: describeFailure }),
  );

/**
 * Places each extra file into the compiler's virtual file system, failing on the first that cannot
 * be placed.
 */
const mapShadows = (
  compiler: NodeCompiler,
  mounted: readonly Mounted[],
): Effect.Effect<void, RenderError> =>
  Effect.forEach(
    mounted,
    (item) =>
      Effect.try({
        try: () => {
          compiler.mapShadow(item.path, Buffer.from(item.content));
        },
        catch: failWith,
      }),
    SEQUENTIAL,
  ).pipe(Effect.asVoid);

/**
 * Compiles a Typst figure with the given theme and files and renders it as SVG or PDF, failing with
 * the compiler's diagnostics.
 */
export const compileFigure = (request: CompileRequest): Effect.Effect<Rendered, RenderError> =>
  Effect.gen(function* compileDocument() {
    const compiler = yield* Effect.try({
      try: () => NodeCompiler.create({ workspace: request.root, inputs: { theme: request.theme } }),
      catch: failWith,
    });
    yield* mapShadows(compiler, request.mounted);
    const compiled = yield* Effect.try({
      try: () => compiler.compile({ mainFilePath: request.file }),
      catch: failWith,
    });
    const document = yield* Effect.fromOption(Option.fromNullishOr(compiled.result)).pipe(
      Effect.mapError(() => RenderError.make({ message: diagnosticsOf(compiler, compiled) })),
    );
    return yield* Effect.try({
      try: () => renderers[request.format](compiler, document),
      catch: failWith,
    });
  });
