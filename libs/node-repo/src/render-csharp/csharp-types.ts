import {
  Array,
  Effect,
  HashMap,
  Option,
  Record,
  Schema,
  SchemaRepresentation,
  String,
  pipe,
} from "effect";
import type { SchemaAST } from "effect";
import { FetchingJSONSchemaStore, InputData, JSONSchemaInput, quicktype } from "quicktype-core";

import { NotAnObject } from "./not-an-object.ts";

/** One schema to render as a top-level C# type, with its name and whether it must be an object. */
export type Root = Readonly<{ name: string; object: boolean; ast: SchemaAST.AST }>;

/** Namespace, JSON framework and top-level schemas of the C# file to generate. */
export type Target = Readonly<{
  namespace: string;
  framework: "NewtonSoft" | "SystemTextJson";
  roots: () => readonly Root[];
}>;

/**
 * JSON Schema draft the combined document declares for quicktype.
 * @hime5 node-repo.csharp-types.json-schema-dialect
 */
const JSON_SCHEMA_DIALECT = "https://json-schema.org/draft/2020-12/schema";

/**
 * Title of the wrapper object that holds every top-level schema as a property.
 * @hime5 node-repo.csharp-types.root
 */
const ROOT = "ProtocolRoots";

/**
 * JSON pointer prefix of references into the shared definitions.
 * @hime5 node-repo.csharp-types.definition-prefix
 */
const DEFINITION_PREFIX = "#/$defs/";

/** JSON Schema that describes an object, either directly or through a reference. */
const ObjectSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal("object") }),
  Schema.Struct({ $ref: Schema.String }),
]);

/** Tells whether a JSON Schema describes an object. */
const isObjectSchema = Schema.is(ObjectSchema);

/** JSON Schema that only points at a definition. */
const RefSchema = Schema.Struct({ $ref: Schema.String });

/** Tells whether a JSON Schema only points at a definition. */
const isRefSchema = Schema.is(RefSchema);

/** Serializes the combined document to JSON text for quicktype. */
const encodeJson = Schema.encodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

/**
 * Builds the titled JSON Schema definitions of every top-level schema, failing when one that must
 * be an object is not.
 */
const definitions = Effect.fn("definitions")(function* definitions(target: Target) {
  const roots = target.roots();
  const asts = yield* pipe(
    roots,
    Array.map(({ ast }) => ast),
    Array.match({ onEmpty: Option.none, onNonEmpty: Option.some }),
    Effect.fromOption,
  );
  const document = SchemaRepresentation.toJsonSchemaMultiDocument(
    SchemaRepresentation.toRepresentations(asts),
  );
  const named = Array.zip(roots, document.schemas);
  yield* pipe(
    named,
    Array.findFirst(([{ object }, schema]) => object && !isObjectSchema(schema)),
    Option.match({
      onNone: () => Effect.void,
      onSome: ([{ name }]) => Effect.fail(NotAnObject.make({ root: name })),
    }),
  );
  const rootSchemas = Record.fromIterableWith(named, ([{ name }, schema]) => [name, schema]);
  return pipe(
    { ...document.definitions, ...rootSchemas },
    Record.map((schema, title) => ({ ...schema, title })),
  );
});

/** Maps each top-level name to the definition its reference points at, or to itself. */
const resolvedNames = (
  names: readonly string[],
  $defs: Readonly<Record<string, unknown>>,
): HashMap.HashMap<string, string> =>
  HashMap.fromIterable(
    pipe(
      names,
      Array.map((name) =>
        pipe(
          Record.get($defs, name),
          Option.filter(isRefSchema),
          Option.map(
            ({ $ref }) => [name, pipe($ref, String.replace(DEFINITION_PREFIX, ""))] as const,
          ),
          Option.getOrElse(() => [name, name] as const),
        ),
      ),
    ),
  );

/** Wraps every top-level schema into one required property of a closed object for quicktype. */
const rootDocument = (
  names: readonly string[],
  $defs: Readonly<Record<string, unknown>>,
): Record<string, unknown> => ({
  $schema: JSON_SCHEMA_DIALECT,
  title: ROOT,
  type: "object",
  properties: Record.fromIterableWith(names, (name) => [
    name,
    { $ref: `${DEFINITION_PREFIX}${name}` },
  ]),
  required: names,
  additionalProperties: false,
  $defs,
});

/** Generates C# classes for the given Effect schemas through JSON Schema and quicktype. */
export const csharpTypes = Effect.fn("csharpTypes")(function* csharpTypes(target: Target) {
  const { namespace, framework } = target;
  const names = pipe(
    target.roots(),
    Array.map(({ name }) => name),
  );
  const $defs = yield* definitions(target);
  const input = new JSONSchemaInput(new FetchingJSONSchemaStore());
  const schema = yield* encodeJson(rootDocument(names, $defs));
  yield* Effect.promise(() => input.addSource({ name: ROOT, schema }));
  const inputData = new InputData();
  inputData.addInput(input);
  const { lines } = yield* Effect.promise(() =>
    quicktype({
      inputData,
      lang: "csharp",
      rendererOptions: {
        framework,
        namespace,
        "array-type": "array",
        features: "complete",
      },
    }),
  );
  return { lines, names: resolvedNames(names, $defs) };
});
