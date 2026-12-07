import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Predicate,
  Record,
  Schema,
  SchemaAST,
  SchemaRepresentation,
  String as Str,
  pipe,
} from "effect";

import { copiesOf, handWrittenCopies, RustFileFailed, staleRust } from "#/check-rust/index.ts";
import type { HandWrittenCopies, RustFile, StaleRust } from "#/check-rust/index.ts";
import { render } from "#/render-rust/index.ts";
import { itemOf, UnsupportedSchema } from "#/rust-item/index.ts";
import type { Constant } from "#/rust-item/index.ts";

export { UnsupportedSchema } from "#/rust-item/index.ts";
export { StaleRust } from "#/check-rust/index.ts";
export { HandWrittenCopies, RustFileFailed } from "#/check-rust/index.ts";
export type { RustFile } from "#/check-rust/index.ts";

/**
 * Schemas and constants to turn into Rust, with the file header, extra derives and types taken from
 * other crates.
 */
export interface Effect2rsInput {
  readonly definitions: Readonly<Record<string, unknown>>;
  readonly header: string;
  readonly derive?: readonly string[];
  readonly external?: Readonly<Record<string, string>>;
}

/** Tells whether an exported value can become a Rust constant. */
const isConstant = Predicate.or(
  Predicate.isString,
  Predicate.or(Predicate.isNumber, Predicate.isBoolean),
);

/**
 * Kinds of schema that take their Rust type name from the export key when they have no identifier.
 * @hime5 node-repo.effect2rs.named-by-export
 */
const NAMED_BY_EXPORT: readonly Predicate.Predicate<SchemaAST.AST>[] = [
  SchemaAST.isObjects,
  SchemaAST.isUnion,
  SchemaAST.isEnum,
  SchemaAST.isDeclaration,
  SchemaAST.isArrays,
  SchemaAST.isSuspend,
];

/** Tells whether a schema kind is named after its export key. */
const namedByExport: Predicate.Predicate<SchemaAST.AST> = (ast) =>
  pipe(
    NAMED_BY_EXPORT,
    Array.some((guard) => guard(ast)),
  );

/** Tells whether a schema becomes its own Rust item. */
const isGenerated: Predicate.Predicate<SchemaAST.AST> = (ast) =>
  namedByExport(ast) || Predicate.isString(SchemaAST.resolveIdentifier(ast));

/** Turns a non-schema export into a Rust constant, failing for unsupported values. */
const constantOf = ([key, value]: readonly [string, unknown]): Effect.Effect<
  Constant,
  UnsupportedSchema
> =>
  pipe(
    Option.liftPredicate(value, isConstant),
    Option.match({
      onNone: () =>
        Effect.fail(
          UnsupportedSchema.make({
            path: key,
            reason: "exports must be schemas, strings, numbers, or booleans",
          }),
        ),
      onSome: (constant) => Effect.succeed({ name: key, value: constant }),
    }),
  );

/** Schema representations with the names the reference policy actually used. */
interface Document {
  readonly references: SchemaRepresentation.References;
  readonly chosen: ReadonlySet<string>;
}

/** Picks the schema exports out of the definitions. */
const schemasOf = (
  definitions: Readonly<Record<string, unknown>>,
): readonly (readonly [string, Schema.Top])[] =>
  pipe(
    Record.toEntries(definitions),
    Array.filter((entry): entry is [string, Schema.Top] => {
      const [, value] = entry;
      return Schema.isSchema(value);
    }),
  );

/** Builds the representations of the exported schemas, naming each by identifier or export key. */
const documentOf = (definitions: Readonly<Record<string, unknown>>): Document => {
  const schemas = schemasOf(definitions);
  const exported = new Map(
    pipe(
      schemas,
      Array.filter(([, schema]) => namedByExport(schema.ast)),
      Array.map(([key, schema]) => [schema.ast, key] as const),
    ),
  );
  const chosen = new Set<string>();
  const policy: SchemaRepresentation.ReferencePolicy = ({ ast, identifier }) =>
    pipe(
      Option.fromNullishOr(identifier),
      Option.orElse(() => Option.fromNullishOr(exported.get(ast))),
      Option.tap((name) => Option.some(chosen.add(name))),
      Option.getOrUndefined,
    );
  const references = pipe(
    schemas,
    Array.map(([, schema]) => schema.ast),
    Array.filter(isGenerated),
    Array.match({
      onEmpty: (): SchemaRepresentation.References => ({}),
      onNonEmpty: (asts) =>
        SchemaRepresentation.toRepresentations(asts, { referencePolicy: policy }).references,
    }),
  );
  return { references, chosen };
};

/** Failure for a schema whose name collides with another or that recurses without an identifier. */
const renamed = (name: string): UnsupportedSchema =>
  UnsupportedSchema.make({
    path: name,
    reason: "another schema has the same name, or a recursive schema has no identifier",
  });

/** Generates Rust source with serde types and constants from Effect schemas and plain exports. */
export const effect2rs = Effect.fn("effect2rs")(function* effect2rs(input: Effect2rsInput) {
  const constants = yield* pipe(
    Record.toEntries(input.definitions),
    Array.filter(([, value]) => !Schema.isSchema(value)),
    (items) => Effect.forEach(items, constantOf, { concurrency: 1 }),
  );
  const { references, chosen } = documentOf(input.definitions);
  const named = Record.toEntries(references);
  yield* pipe(
    named,
    Array.findFirst(([name]) => !chosen.has(name)),
    Option.match({
      onNone: () => Effect.void,
      onSome: ([name]) => Effect.fail(renamed(name)),
    }),
  );
  const items = yield* Effect.forEach(named, itemOf(references), { concurrency: 1 });
  const external = input.external ?? {};
  return render({
    header: input.header,
    derive: input.derive ?? [],
    items: pipe(
      items,
      Array.filter(({ name }) => !Record.has(external, name)),
    ),
    imported: pipe(
      items,
      Array.filter(({ name }) => Record.has(external, name)),
    ),
    external,
    constants,
  });
});

/**
 * Generator input with the path, current content and neighboring files of the Rust output to check.
 */
export interface RustCheck extends Effect2rsInput {
  readonly path: string;
  readonly current: Option.Option<string>;
  readonly siblings: readonly RustFile[];
}

/**
 * Fails when the generated Rust output is stale or when neighboring files hand-write copies of its
 * items.
 */
export const checkRust = Effect.fn("effect2rs.checkRust")(function* checkRust(check: RustCheck) {
  const source = yield* effect2rs(check);
  yield* pipe(
    check.current,
    Option.filter((current) => current === source),
    Option.match({
      onNone: () => Effect.fail(staleRust(check.path)),
      onSome: () => Effect.void,
    }),
  );
  return yield* pipe(
    copiesOf(source)(check.siblings),
    Array.match({
      onEmpty: () => Effect.void,
      onNonEmpty: (copies) => Effect.fail(handWrittenCopies(copies)),
    }),
  );
});

/** Generator input together with the file the Rust is written to. */
export interface RustOutput extends Effect2rsInput {
  readonly output: string;
}

/**
 * Extension of the Rust source files searched for hand-written copies.
 * @hime5 node-repo.effect2rs.rust-file
 */
const RUST_FILE = ".rs";

/** Reads one Rust file with its path. */
const readRust = Effect.fn("effect2rs.readRust")(function* readRust(file: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const source = yield* fileSystem.readFileString(file);
  return { path: file, source };
});

/** Reads every other Rust file under the output's directory. */
const siblingsOf = Effect.fn("effect2rs.siblingsOf")(function* siblingsOf(output: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = path.dirname(output);
  const entries = yield* fileSystem.readDirectory(directory, { recursive: true });
  const files = pipe(
    entries,
    Array.filter(Str.endsWith(RUST_FILE)),
    Array.map((entry) => path.join(directory, entry)),
    Array.filter((file) => path.resolve(file) !== path.resolve(output)),
    Array.sortBy(Str.Order),
  );
  return yield* Effect.forEach(files, readRust, { concurrency: 1 });
});

/** Generates Rust and writes it to the output file, creating its directory. */
const writeRust = Effect.fn("effect2rs.writeRust")(function* writeRust(target: RustOutput) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const source = yield* effect2rs(target);
  yield* fileSystem.makeDirectory(path.dirname(target.output), { recursive: true });
  yield* fileSystem.writeFileString(target.output, source);
});

/** Checks one output file on disk against freshly generated Rust and its neighbors. */
const checkRustOutput = Effect.fn("effect2rs.checkRustOutput")(function* checkRustOutput(
  target: RustOutput,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const current = yield* Effect.option(fileSystem.readFileString(target.output));
  const siblings = yield* siblingsOf(target.output);
  yield* checkRust({ ...target, path: target.output, current, siblings });
});

/** Writes every Rust output, or only checks them when asked to. */
const syncOutputs = Effect.fn("effect2rs.syncOutputs")(function* syncOutputs(
  outputs: readonly RustOutput[],
  options: Readonly<{ check: boolean }>,
) {
  if (options.check) {
    yield* Effect.forEach(outputs, checkRustOutput, { concurrency: 1, discard: true });
    return;
  }
  yield* Effect.forEach(outputs, writeRust, { concurrency: 1, discard: true });
});

/** Every way writing or checking generated Rust can fail. */
export type SyncFailure = StaleRust | HandWrittenCopies | UnsupportedSchema | RustFileFailed;

/**
 * Writes or checks generated Rust files with Node services, reporting file system errors as typed
 * failures.
 */
export const syncRust = (
  outputs: readonly RustOutput[],
  options: Readonly<{ check: boolean }>,
): Effect.Effect<void, SyncFailure> =>
  Layer.build(nodeServices).pipe(
    Effect.flatMap((services) => Effect.provideContext(syncOutputs(outputs, options), services)),
    Effect.catchTag("PlatformError", ({ message }) =>
      Effect.fail(RustFileFailed.make({ message })),
    ),
    Effect.scoped,
  );
