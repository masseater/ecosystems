import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";
import { isInterfaceDeclaration, isTypeAliasDeclaration } from "tsrs/ast/is";
import type { Checker, Type } from "tsrs/sync";
import { expect } from "vite-plus/test";

import { openWorkspace, withProject } from "#/project/index.ts";
import { RepositoryFiles } from "#/repository-files.ts";
import { directoryWith, fixtureLayer } from "#/repository-fixtures.ts";
import { descendantsOf } from "#/syntax.ts";

import {
  finiteOrObjectValuesOf,
  finiteValuesOf,
  literalUnionOf,
  literalValuesOf,
  objectValuesOf,
  schemaTypeOf,
  vocabularyOf,
} from "./values.ts";

/** @hime5 repo-kit.test.values-types.source */
const TYPES_SOURCE =
  'export type Mode = "alpha" | "beta";\n' +
  'export type Single = "only";\n' +
  'export type WithUndefined = "alpha" | "beta" | undefined;\n' +
  'export type WithNumber = "alpha" | "beta" | number;\n' +
  'export type OneOptional = "alpha" | undefined;\n' +
  'export type Colors = ("red" | "blue")[];\n' +
  "export type PlainArray = string[];\n" +
  'export interface SchemaLike { readonly Type: "yes" | "no"; }\n' +
  'export interface OutputLike { readonly _output: "on" | "off"; }\n' +
  "export interface UntypedSchema { readonly value: string; }\n" +
  'export interface Palette { readonly main: "red"; readonly accent: "blue"; }\n' +
  "export interface Empty {}\n" +
  "export type AnyText = string;\n";

/** @hime5 repo-kit.test.values-types.context */
interface TypesContext {
  readonly checker: Checker;
  readonly type: (name: string) => Type;
}

/** @hime5 repo-kit.test.values-types.expected-literal-results */
const EXPECTED_LITERAL_RESULTS = {
  literalValues: Option.some(["alpha", "beta"]),
  literalValuesSingle: Option.none(),
  literalValuesDuplicate: Option.none(),
  literalUnion: Option.some(["alpha", "beta"]),
  literalUnionSingle: Option.none(),
  schemaType: Option.some(["no", "yes"]),
  outputType: Option.some(["off", "on"]),
  untypedSchema: Option.none(),
  finiteMode: Option.some(["alpha", "beta"]),
  finiteColors: Option.some(["blue", "red"]),
  finiteSchema: Option.some(["no", "yes"]),
  finitePlainArray: Option.none(),
  finiteSingle: Option.none(),
};

/** @hime5 repo-kit.test.values-types.expected-object-results */
const EXPECTED_OBJECT_RESULTS = {
  objectValues: Option.some(["red", "blue"]),
  objectValuesEmpty: Option.none(),
  objectValuesUntyped: Option.none(),
  finiteOrObject: Option.some(["red", "blue"]),
  finiteOrObjectText: Option.none(),
  vocabulary: Option.some({ values: ["alpha", "beta"], admitsUnnamedValues: false }),
  vocabularyWithUndefined: Option.some({
    values: ["alpha", "beta"],
    admitsUnnamedValues: false,
  }),
  vocabularyWithNumber: Option.some({
    values: ["alpha", "beta"],
    admitsUnnamedValues: true,
  }),
  vocabularySingle: Option.none(),
  vocabularyOneOptional: Option.none(),
};

const typeNamed = (
  checker: Checker,
  sourceFile: Parameters<typeof descendantsOf>[0],
  name: string,
): Type => {
  const aliases = pipe(descendantsOf(sourceFile), Arr.filter(isTypeAliasDeclaration));
  const interfaces = pipe(descendantsOf(sourceFile), Arr.filter(isInterfaceDeclaration));
  const aliasName = pipe(
    aliases,
    Arr.findFirst((candidate) => candidate.name.text === name),
    Option.map((candidate) => candidate.name),
  );
  const interfaceName = pipe(
    interfaces,
    Arr.findFirst((candidate) => candidate.name.text === name),
    Option.map((candidate) => candidate.name),
  );
  const declaredName = pipe(
    aliasName,
    Option.orElse(() => interfaceName),
    Option.getOrThrow,
  );
  return checker.getTypeAtLocation(declaredName);
};

const memberTypes = (type: Type): readonly Type[] => {
  if (type.isUnionType()) {
    return type.getTypes();
  }
  return [type];
};

const schemaValuesOf = (
  checker: Checker,
  candidate: Type,
): Option.Option<readonly (string | number)[]> =>
  pipe(schemaTypeOf(checker)(candidate), Option.flatMap(literalUnionOf));

/** @hime5 repo-kit.test.values-types.open-types */
const openTypes = Effect.gen(function* openTypes() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": '{"name":"fixture"}\n',
    "tsconfig.json":
      '{"compilerOptions":{"module":"nodenext","noEmit":true,"strict":true},"include":["src"]}\n',
    "src/types.ts": TYPES_SOURCE,
  });
  const workspace = yield* openWorkspace(root, "@marker");
  const config = files.join(root, "tsconfig.json");
  return yield* withProject(workspace)(config)((project): Effect.Effect<TypesContext> => {
    const { checker } = project;
    const sourceFile = Option.getOrThrow(
      pipe(
        project.sourceFiles,
        Arr.findFirst((file) => Str.endsWith("/src/types.ts")(file.fileName)),
      ),
    );
    const type = (name: string): Type => typeNamed(checker, sourceFile, name);
    return Effect.succeed({ checker, type });
  });
});

layer(fixtureLayer)("values", (it) => {
  it.effect("reads literal, schema and finite values", () =>
    Effect.gen(function* readsLiteralValues() {
      const context = yield* openTypes;
      const found = Option.getOrThrow(context);
      const { checker, type } = found;
      const observed = {
        literalValues: literalValuesOf(memberTypes(type("Mode"))),
        literalValuesSingle: literalValuesOf([type("Single")]),
        literalValuesDuplicate: literalValuesOf([
          ...memberTypes(type("Mode")),
          ...memberTypes(type("Mode")),
        ]),
        literalUnion: literalUnionOf(type("Mode")),
        literalUnionSingle: literalUnionOf(type("Single")),
        schemaType: schemaValuesOf(checker, type("SchemaLike")),
        outputType: schemaValuesOf(checker, type("OutputLike")),
        untypedSchema: schemaTypeOf(checker)(type("UntypedSchema")),
        finiteMode: finiteValuesOf(checker)(type("Mode")),
        finiteColors: finiteValuesOf(checker)(type("Colors")),
        finiteSchema: finiteValuesOf(checker)(type("SchemaLike")),
        finitePlainArray: finiteValuesOf(checker)(type("PlainArray")),
        finiteSingle: finiteValuesOf(checker)(type("Single")),
      };

      expect(observed).toStrictEqual(EXPECTED_LITERAL_RESULTS);
    }),
  );
});

layer(fixtureLayer)("values objects", (it) => {
  it.effect("reads object and vocabulary values", () =>
    Effect.gen(function* readsObjectValues() {
      const context = yield* openTypes;
      const found = Option.getOrThrow(context);
      const { checker, type } = found;
      const observed = {
        objectValues: objectValuesOf(checker)(type("Palette")),
        objectValuesEmpty: objectValuesOf(checker)(type("Empty")),
        objectValuesUntyped: objectValuesOf(checker)(type("UntypedSchema")),
        finiteOrObject: finiteOrObjectValuesOf(checker)(type("Palette")),
        finiteOrObjectText: finiteOrObjectValuesOf(checker)(type("AnyText")),
        vocabulary: vocabularyOf(checker)(type("Mode")),
        vocabularyWithUndefined: vocabularyOf(checker)(type("WithUndefined")),
        vocabularyWithNumber: vocabularyOf(checker)(type("WithNumber")),
        vocabularySingle: vocabularyOf(checker)(type("Single")),
        vocabularyOneOptional: vocabularyOf(checker)(type("OneOptional")),
      };

      expect(observed).toStrictEqual(EXPECTED_OBJECT_RESULTS);
    }),
  );
});
