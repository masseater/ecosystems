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
import { nodeServicesLayer as nodeServices } from "#/node-services.ts";
import { declaredNames, render } from "#/render-rust/index.ts";
import type { Rendering } from "#/render-rust/index.ts";
import { itemOf, UnsupportedSchema } from "#/rust-item/index.ts";
import type { Constant } from "#/rust-item/index.ts";

export { UnsupportedSchema } from "#/rust-item/index.ts";
export { StaleRust } from "#/check-rust/index.ts";
export { HandWrittenCopies, RustFileFailed } from "#/check-rust/index.ts";
export type { RustFile } from "#/check-rust/index.ts";

/** @hime5 node-repo.effect2rs.effect2rs-input */
export interface Effect2rsInput {
  readonly definitions: Readonly<Record<string, unknown>>;
  readonly header: string;
  readonly derive?: readonly string[];
  readonly external?: Readonly<Record<string, string>>;
}

const isConstant = Predicate.or(
  Predicate.isString,
  Predicate.or(Predicate.isNumber, Predicate.isBoolean),
);

/** @hime5 node-repo.effect2rs.named-by-export */
const NAMED_BY_EXPORT: readonly Predicate.Predicate<SchemaAST.AST>[] = [
  SchemaAST.isObjects,
  SchemaAST.isUnion,
  SchemaAST.isEnum,
  SchemaAST.isDeclaration,
  SchemaAST.isArrays,
  SchemaAST.isSuspend,
];

const namedByExport: Predicate.Predicate<SchemaAST.AST> = (ast) =>
  pipe(
    NAMED_BY_EXPORT,
    Array.some((guard) => guard(ast)),
  );

const isGenerated: Predicate.Predicate<SchemaAST.AST> = (ast) =>
  namedByExport(ast) || Predicate.isString(SchemaAST.resolveIdentifier(ast));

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

/** @hime5 node-repo.effect2rs.document */
interface Document {
  readonly references: SchemaRepresentation.References;
  readonly chosen: ReadonlySet<string>;
}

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

const renamed = (name: string): UnsupportedSchema =>
  UnsupportedSchema.make({
    path: name,
    reason: "another schema has the same name, or a recursive schema has no identifier",
  });

const renderingOf = Effect.fn("effect2rs.renderingOf")(function* renderingOf(
  input: Effect2rsInput,
) {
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
  const rendering: Rendering = {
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
  };
  return rendering;
});

export const effect2rs = Effect.fn("effect2rs")(function* effect2rs(input: Effect2rsInput) {
  const rendering = yield* renderingOf(input);
  return render(rendering);
});

/** @hime5 node-repo.effect2rs.rust-check */
export interface RustCheck extends Effect2rsInput {
  readonly path: string;
  readonly current: Option.Option<string>;
  readonly siblings: readonly RustFile[];
}

export const checkRust = Effect.fn("effect2rs.checkRust")(function* checkRust(check: RustCheck) {
  const rendering = yield* renderingOf(check);
  const source = render(rendering);
  yield* pipe(
    check.current,
    Option.filter((current) => current === source),
    Option.match({
      onNone: () => Effect.fail(staleRust(check.path)),
      onSome: () => Effect.void,
    }),
  );
  const copies = yield* copiesOf(declaredNames(rendering))(check.siblings);
  return yield* pipe(
    copies,
    Array.match({
      onEmpty: () => Effect.void,
      onNonEmpty: (found) => Effect.fail(handWrittenCopies(found)),
    }),
  );
});

/** @hime5 node-repo.effect2rs.rust-output */
export interface RustOutput extends Effect2rsInput {
  readonly output: string;
}

/** @hime5 node-repo.effect2rs.rust-file */
const RUST_FILE = ".rs";

const readRust = Effect.fn("effect2rs.readRust")(function* readRust(file: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const source = yield* fileSystem.readFileString(file);
  return { path: file, source };
});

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

const writeRust = Effect.fn("effect2rs.writeRust")(function* writeRust(target: RustOutput) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const source = yield* effect2rs(target);
  yield* fileSystem.makeDirectory(path.dirname(target.output), { recursive: true });
  yield* fileSystem.writeFileString(target.output, source);
});

const checkRustOutput = Effect.fn("effect2rs.checkRustOutput")(function* checkRustOutput(
  target: RustOutput,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const current = yield* Effect.option(fileSystem.readFileString(target.output));
  const siblings = yield* siblingsOf(target.output);
  yield* checkRust({ ...target, path: target.output, current, siblings });
});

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

/** @hime5 node-repo.effect2rs.sync-failure */
export type SyncFailure = StaleRust | HandWrittenCopies | UnsupportedSchema | RustFileFailed;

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
