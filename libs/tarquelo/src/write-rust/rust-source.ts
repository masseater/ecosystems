import {
  Array,
  Effect,
  Option,
  Predicate,
  Record,
  SchemaAST,
  SchemaRepresentation,
  pipe,
} from "effect";
import type { Schema } from "effect";

import { renamed } from "#/refuse-schema/index.ts";
import type { UnsupportedSchema } from "#/refuse-schema/index.ts";
import { declaredNames, refusalIn, render } from "#/render-rust/index.ts";
import type { Rendering } from "#/render-rust/index.ts";
import { itemOf } from "#/rust-item/index.ts";

/** @hime5 tarquelo.rust-source.types */
type Types = Readonly<Record<string, Schema.Top>>;

/**
 * @hime5 tarquelo.rust-source.definitions
 * @internal
 */
export type Definitions = Readonly<{
  types: Types;
  constants?: Readonly<Record<string, boolean | number | string>> | undefined;
  derive?: readonly string[] | undefined;
  external?: Readonly<Record<string, string>> | undefined;
}>;

/** @hime5 tarquelo.rust-source.source */
type RustSource = Readonly<{ source: string; names: readonly string[] }>;

/** @hime5 tarquelo.rust-source.named-by-export */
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

/** @hime5 tarquelo.rust-source.document */
interface Document {
  readonly references: SchemaRepresentation.References;
  readonly chosen: ReadonlySet<string>;
}

const documentOf = (types: Types): Document => {
  const schemas = Record.toEntries(types);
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

const renderingOf = Effect.fn(function* renderingOf(
  header: string,
  { types, constants = {}, derive = [], external = {} }: Definitions,
) {
  const { references, chosen } = documentOf(types);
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
  const rendering: Rendering = {
    header,
    derive,
    items: pipe(
      items,
      Array.filter(({ name }) => !Record.has(external, name)),
    ),
    imported: pipe(
      items,
      Array.filter(({ name }) => Record.has(external, name)),
    ),
    external,
    constants: pipe(
      Record.toEntries(constants),
      Array.map(([name, value]) => ({ name, value })),
    ),
  };
  yield* pipe(
    refusalIn(rendering),
    Option.match({ onNone: () => Effect.void, onSome: (refusal) => Effect.fail(refusal) }),
  );
  return rendering;
});

/** @internal */
export const rustSource = (
  header: string,
  definitions: Definitions,
): Effect.Effect<RustSource, UnsupportedSchema> =>
  renderingOf(header, definitions).pipe(
    Effect.map((rendering) => ({ source: render(rendering), names: declaredNames(rendering) })),
  );
