import { toJson } from "@r_masseater/quinvaro";
import {
  Array as Arr,
  Effect,
  Match,
  Option,
  Predicate,
  Record as Rec,
  Schema,
  SchemaRepresentation,
  String as Str,
  pipe,
} from "effect";

import { UnsupportedSchema, renamed } from "#/refuse-schema/index.ts";

/** @hime5 tarquelo.csharp-source.constant */
type Constant = boolean | number | string;

/**
 * @hime5 tarquelo.csharp-source.definitions
 * @internal
 */
export type Definitions = Readonly<{
  namespace: string;
  json: "NewtonSoft" | "SystemTextJson";
  types: Readonly<Record<string, Schema.Top>>;
  constants?: Readonly<Record<string, Readonly<Record<string, Constant>>>> | undefined;
  declarations?: ((nameOf: (type: string) => string) => readonly string[]) | undefined;
}>;

/** @hime5 tarquelo.csharp-source.json-schema */
type JsonSchema = Readonly<Record<string, unknown>>;

/** @hime5 tarquelo.csharp-source.json-schema-dialect */
const JSON_SCHEMA_DIALECT = "https://json-schema.org/draft/2020-12/schema";

/** @hime5 tarquelo.csharp-source.root */
const ROOT = "ProtocolRoots";

/** @hime5 tarquelo.csharp-source.definition-prefix */
const DEFINITION_PREFIX = "#/$defs/";

/** @hime5 tarquelo.csharp-source.indent */
const INDENT = "    ";

/** @hime5 tarquelo.csharp-source.largest-int */
const LARGEST_INT = 2_147_483_647;

/** @hime5 tarquelo.csharp-source.long-limit */
const LONG_LIMIT = 9_223_372_036_854_775_808;

/** @hime5 tarquelo.csharp-source.reference */
const Reference = Schema.Struct({ $ref: Schema.String });

/** @hime5 tarquelo.csharp-source.unnamed */
const Unnamed = Schema.Struct({
  type: Schema.Literals(["array", "boolean", "integer", "null", "number", "string"]),
  enum: Schema.optionalKey(Schema.Never),
});

const isReference = Schema.is(Reference);

const isUnnamed = Schema.is(Unnamed);

const targetOf = (schema: JsonSchema): Option.Option<string> =>
  pipe(
    Option.liftPredicate(schema, isReference),
    Option.map(({ $ref }) => pipe($ref, Str.replace(DEFINITION_PREFIX, ""))),
  );

/** @hime5 tarquelo.csharp-source.definitions-of */
type Named = Readonly<{
  $defs: Readonly<Record<string, JsonSchema>>;
  names: Readonly<Record<string, string>>;
}>;

/** @hime5 tarquelo.csharp-source.documented */
interface Documented {
  readonly definitions: Readonly<Record<string, JsonSchema>>;
  readonly roots: readonly (readonly [string, JsonSchema])[];
  readonly chosen: ReadonlySet<string>;
}

const documented = (types: Definitions["types"]): Documented => {
  const chosen = new Set<string>();
  const referencePolicy: SchemaRepresentation.ReferencePolicy = ({ identifier }) =>
    pipe(
      Option.fromNullishOr(identifier),
      Option.tap((name) => Option.some(chosen.add(name))),
      Option.getOrUndefined,
    );
  return pipe(
    Rec.values(types),
    Arr.map(({ ast }) => ast),
    Arr.match({
      onEmpty: (): Documented => ({ definitions: {}, roots: [], chosen }),
      onNonEmpty: (asts): Documented => {
        const { definitions, schemas } = SchemaRepresentation.toJsonSchemaMultiDocument(
          SchemaRepresentation.toRepresentations(asts, { referencePolicy }),
        );
        return { definitions, roots: Arr.zip(Rec.keys(types), schemas), chosen };
      },
    }),
  );
};

const refusalIn =
  ({ definitions, chosen }: Documented, { $defs, names }: Named) =>
  (own: readonly string[]): Option.Option<UnsupportedSchema> =>
    pipe(
      [
        ...pipe(
          Rec.keys(definitions),
          Arr.filter((name) => !chosen.has(name)),
        ),
        ...pipe(
          own,
          Arr.filter((name) => Rec.has(definitions, name)),
        ),
      ],
      Arr.head,
      Option.map(renamed),
      Option.orElse(() =>
        pipe(
          Rec.toEntries(names),
          Arr.findFirst(([, target]) => pipe(Rec.get($defs, target), Option.exists(isUnnamed))),
          Option.map(([path]) =>
            UnsupportedSchema.make({
              path,
              reason: "only a struct, a union or a set of literals becomes a C# type",
            }),
          ),
        ),
      ),
    );

const namedOf = (types: Definitions["types"]): Effect.Effect<Named, UnsupportedSchema> => {
  const document = documented(types);
  const own = pipe(
    document.roots,
    Arr.filter(([, schema]) => Option.isNone(targetOf(schema))),
    Rec.fromEntries,
  );
  const names = Rec.fromIterableWith(document.roots, ([name, schema]) => [
    name,
    Option.getOrElse(targetOf(schema), () => name),
  ]);
  const $defs = pipe(
    { ...document.definitions, ...own },
    Rec.map((schema, title): JsonSchema => ({ ...schema, title })),
  );
  const named = { $defs, names };
  return pipe(
    refusalIn(document, named)(Rec.keys(own)),
    Option.match({
      onNone: () => Effect.succeed(named),
      onSome: (refusal) => Effect.fail(refusal),
    }),
  );
};

const documentOf = ({ $defs, names }: Named): JsonSchema => {
  const targets = Arr.dedupe(Rec.values(names));
  return {
    $schema: JSON_SCHEMA_DIALECT,
    title: ROOT,
    type: "object",
    properties: Rec.fromIterableWith(targets, (name) => [
      name,
      { $ref: `${DEFINITION_PREFIX}${name}` },
    ]),
    required: targets,
    additionalProperties: false,
    $defs,
  };
};

const typeLines = Effect.fn(function* typeLines(
  { namespace, json }: Definitions,
  document: JsonSchema,
) {
  const { FetchingJSONSchemaStore, InputData, JSONSchemaInput, quicktype } = yield* Effect.promise(
    () => import("quicktype-core"),
  );
  const input = new JSONSchemaInput(new FetchingJSONSchemaStore());
  yield* Effect.promise(() => input.addSource({ name: ROOT, schema: toJson(document) }));
  const inputData = new InputData();
  inputData.addInput(input);
  const { lines } = yield* Effect.promise(() =>
    quicktype({
      inputData,
      lang: "csharp",
      rendererOptions: { framework: json, namespace, "array-type": "array", features: "complete" },
    }),
  );
  return lines;
});

const constantLine = ([name, value]: readonly [string, Constant]): string => {
  const type = Match.value(value).pipe(
    Match.when(Predicate.isString, () => "string"),
    Match.when(Predicate.isBoolean, () => "bool"),
    Match.when(
      (count) => Number.isInteger(count) && Math.abs(count) <= LARGEST_INT,
      () => "int",
    ),
    Match.when(
      (count) => Number.isInteger(count) && Math.abs(count) < LONG_LIMIT,
      () => "long",
    ),
    Match.orElse(() => "double"),
  );
  return `${INDENT}public const ${type} ${name} = ${toJson(value)};`;
};

const unwritable = ({ constants = {} }: Definitions): Option.Option<UnsupportedSchema> =>
  pipe(
    Rec.toEntries(constants),
    Arr.flatMap(([owner, values]) =>
      pipe(
        Rec.toEntries(values),
        Arr.map(([name, value]) => [`${owner}.${name}`, value] as const),
      ),
    ),
    Arr.findFirst(([, value]) => Predicate.isNumber(value) && !Number.isFinite(value)),
    Option.map(([path]) =>
      UnsupportedSchema.make({ path, reason: "NaN and the infinities have no literal" }),
    ),
  );

const constantLines = ([name, values]: readonly [
  string,
  Readonly<Record<string, Constant>>,
]): readonly string[] => [
  `public static class ${name}`,
  "{",
  ...pipe(Rec.toEntries(values), Arr.map(constantLine)),
  "}",
];

const indented = (line: string): string => {
  if (Str.isEmpty(line)) {
    return line;
  }
  return `${INDENT}${line}`;
};

const extraLines = (
  { namespace, constants = {}, declarations = (): readonly string[] => [] }: Definitions,
  names: Named["names"],
): readonly string[] => {
  const nameOf = (type: string): string =>
    pipe(
      Rec.get(names, type),
      Option.getOrElse(() => type),
    );
  const blocks = pipe(
    [...pipe(Rec.toEntries(constants), Arr.map(constantLines)), declarations(nameOf)],
    Arr.filter(Arr.isReadonlyArrayNonEmpty),
  );
  if (Arr.isReadonlyArrayEmpty(blocks)) {
    return [];
  }
  return [
    "",
    `namespace ${namespace}`,
    "{",
    ...pipe(blocks, Arr.intersperse([""]), Arr.flatten, Arr.map(indented)),
    "}",
  ];
};

/** @internal */
export const csharpSource = (
  header: string,
  definitions: Definitions,
): Effect.Effect<string, UnsupportedSchema> =>
  Effect.gen(function* written() {
    const named = yield* namedOf(definitions.types);
    yield* pipe(
      unwritable(definitions),
      Option.match({ onNone: () => Effect.void, onSome: (refusal) => Effect.fail(refusal) }),
    );
    const lines = yield* typeLines(definitions, documentOf(named));
    return pipe([header, ...lines, ...extraLines(definitions, named.names), ""], Arr.join("\n"));
  });
