import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";
import type {
  ClassDeclaration,
  EnumDeclaration,
  ExportDeclaration,
  Identifier,
  ImportDeclaration,
  InterfaceDeclaration,
  NumericLiteral,
  SourceFile,
  TypeAliasDeclaration,
  VariableDeclaration,
  VariableStatement,
} from "tsrs/ast";
import { SyntaxKind } from "tsrs/ast";
import {
  isClassDeclaration,
  isEnumDeclaration,
  isExportDeclaration,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isNumericLiteral,
  isTypeAliasDeclaration,
  isVariableDeclaration,
  isVariableStatement,
} from "tsrs/ast/is";
import type { Symbol as TypeSymbol } from "tsrs/sync";
import { expect } from "vite-plus/test";

import { openWorkspace, withProject } from "#/project/index.ts";
import { RepositoryFiles } from "#/repository-files.ts";
import { directoryWith, fixtureLayer } from "#/repository-fixtures.ts";

import {
  carriesTag,
  childrenOf,
  contains,
  declarationsOf,
  declaresAType,
  descendantsOf,
  importedModulesOf,
  isAliasSymbol,
  isExternalDeclaration,
  isGenericDeclaration,
  isInsideAny,
  isOutsideDeclaration,
  isTypeDeclaration,
  moduleSpecifierLiteralOf,
  moduleSpecifierOf,
  positionOf,
  propertyNamesOf,
  referencedSymbols,
  resolvedSymbol,
  symbolAt,
  symbolAtLocation,
} from "./syntax.ts";

type Project = Parameters<Parameters<ReturnType<ReturnType<typeof withProject>>>[0]>[0];

/** @hime5 repo-kit.test.syntax-project.second-index */
const SECOND_INDEX = 1;

/** @hime5 repo-kit.test.syntax-project.kind-count */
const KIND_COUNT = 3;

/** @hime5 repo-kit.test.syntax-project.foo-nodes */
interface FooNodes {
  readonly fooInterface: InterfaceDeclaration;
  readonly fooGeneric: TypeAliasDeclaration;
  readonly fooEnum: EnumDeclaration;
  readonly fooClass: ClassDeclaration;
  readonly fooVariable: VariableDeclaration;
}

/** @hime5 repo-kit.test.syntax-project.fixture */
const syntaxFixture = Effect.gen(function* syntaxFixture() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": '{"name":"fixture","type":"module"}\n',
    "tsconfig.json":
      '{"compilerOptions":{"module":"nodenext","noEmit":true,"strict":true},"include":["src"]}\n',
    "src/foo.ts":
      "export interface Foo { first: string; second: number }\n" +
      "export type Generic<T> = { value: T };\n" +
      "export enum Kind { A, B }\n" +
      'export class Thing { type: "Thing" = "Thing"; }\n' +
      "export const plain = 1;\n",
    "src/bar.ts": "export const bar = 2;\n",
    "src/position.ts": "const value = 1;\nconst other = 2;\n",
    "src/main.ts":
      'import { Foo } from "./foo.js";\n' +
      'import * as ns from "./foo.js";\n' +
      'export type { bar } from "./bar.js";\n' +
      'import type { Dep } from "dep";\n' +
      'export interface Tagged { readonly type: "Tagged"; value: string }\n' +
      "export interface GenericLocal<T> { value: T }\n" +
      "export type Empty = {};\n" +
      "export const used = ns;\n",
    "node_modules/dep/package.json": '{"name":"dep","version":"1.0.0","types":"./index.d.ts"}\n',
    "node_modules/dep/index.d.ts": "export interface Dep { fromDep: string }\n",
  });
  const workspace = yield* openWorkspace(root, "@marker");
  return { config: files.join(root, "tsconfig.json"), workspace };
});

const sourceOf = (files: readonly SourceFile[], suffix: string): SourceFile =>
  Option.getOrThrow(
    pipe(
      files,
      Arr.findFirst((file) => Str.endsWith(suffix)(file.fileName)),
    ),
  );

const mainOf = (project: Project): SourceFile => sourceOf(project.sourceFiles, "/src/main.ts");

const fooOf = (project: Project): SourceFile => sourceOf(project.sourceFiles, "/src/foo.ts");

const positionOfSource = (project: Project): SourceFile =>
  sourceOf(project.sourceFiles, "/src/position.ts");

const importDeclarations = (source: SourceFile): readonly ImportDeclaration[] =>
  pipe(source.statements, Arr.filter(isImportDeclaration));

const importOf = (source: SourceFile): ImportDeclaration =>
  Option.getOrThrow(Arr.head(importDeclarations(source)));

const exportOf = (source: SourceFile): ExportDeclaration =>
  Option.getOrThrow(pipe(source.statements, Arr.findFirst(isExportDeclaration)));

const interfaceNamed = (
  declarations: readonly InterfaceDeclaration[],
  name: string,
): InterfaceDeclaration =>
  Option.getOrThrow(
    pipe(
      declarations,
      Arr.findFirst((candidate) => candidate.name.text === name),
    ),
  );

const typeAliasNamed = (
  declarations: readonly TypeAliasDeclaration[],
  name: string,
): TypeAliasDeclaration =>
  Option.getOrThrow(
    pipe(
      declarations,
      Arr.findFirst((candidate) => candidate.name.text === name),
    ),
  );

const classNamed = (declarations: readonly ClassDeclaration[], name: string): ClassDeclaration =>
  Option.getOrThrow(
    pipe(
      declarations,
      Arr.findFirst((candidate) =>
        pipe(
          Option.fromUndefinedOr(candidate.name),
          Option.exists((identifier) => identifier.text === name),
        ),
      ),
    ),
  );

const mainInterfaces = (main: SourceFile): readonly InterfaceDeclaration[] =>
  pipe(main.statements, Arr.filter(isInterfaceDeclaration));

const variableStatements = (source: SourceFile): readonly VariableStatement[] =>
  pipe(source.statements, Arr.filter(isVariableStatement));

const identifierNamed = (
  node: SourceFile | VariableStatement | ImportDeclaration,
  name: string,
): Identifier =>
  Option.getOrThrow(
    pipe(
      descendantsOf(node),
      Arr.filter(isIdentifier),
      Arr.findFirst((candidate) => candidate.text === name),
    ),
  );

const numericLiteralOf = (statement: VariableStatement): NumericLiteral =>
  Option.getOrThrow(pipe(descendantsOf(statement), Arr.findFirst(isNumericLiteral)));

const dependencyOf = (project: Project): SourceFile =>
  Option.getOrThrow(
    pipe(
      project.programFiles,
      Arr.findFirst((file) => Str.endsWith("/node_modules/dep/index.d.ts")(file)),
      Option.flatMap((file) => Option.fromUndefinedOr(project.program.getSourceFile(file))),
    ),
  );

const defaultLibOf = (project: Project): Option.Option<SourceFile> =>
  pipe(
    project.programFiles,
    Arr.findFirst((file) => Str.endsWith("/lib.es5.d.ts")(file)),
    Option.flatMap((file) => Option.fromUndefinedOr(project.program.getSourceFile(file))),
  );

const fooInterfaceOf = (foo: SourceFile): InterfaceDeclaration =>
  interfaceNamed(pipe(descendantsOf(foo), Arr.filter(isInterfaceDeclaration)), "Foo");

const fooClassOf = (foo: SourceFile): ClassDeclaration =>
  classNamed(pipe(descendantsOf(foo), Arr.filter(isClassDeclaration)), "Thing");

const namesOfSymbols = (symbols: readonly TypeSymbol[]): readonly string[] =>
  pipe(
    symbols,
    Arr.map((symbol) => symbol.name),
  );

const valueStatementOf = (project: Project): VariableStatement => {
  const position = positionOfSource(project);
  return Option.getOrThrow(Arr.head(variableStatements(position)));
};

const fooNodes = (foo: SourceFile): FooNodes => ({
  fooInterface: fooInterfaceOf(foo),
  fooGeneric: typeAliasNamed(
    pipe(descendantsOf(foo), Arr.filter(isTypeAliasDeclaration)),
    "Generic",
  ),
  fooEnum: Option.getOrThrow(pipe(descendantsOf(foo), Arr.findFirst(isEnumDeclaration))),
  fooClass: fooClassOf(foo),
  fooVariable: Option.getOrThrow(pipe(descendantsOf(foo), Arr.findFirst(isVariableDeclaration))),
});

/** @hime5 repo-kit.test.syntax-project.expected-node-observations */
const EXPECTED_NODE_OBSERVATIONS = {
  childrenKinds: [
    SyntaxKind.ImportDeclaration,
    SyntaxKind.ImportDeclaration,
    SyntaxKind.ExportDeclaration,
  ],
  statementKinds: [
    SyntaxKind.ImportDeclaration,
    SyntaxKind.ImportDeclaration,
    SyntaxKind.ExportDeclaration,
  ],
  numericChildren: [],
  identifierDescendants: [],
  descendants: [
    SyntaxKind.ExportKeyword,
    SyntaxKind.Identifier,
    SyntaxKind.PropertyDeclaration,
    SyntaxKind.Identifier,
    SyntaxKind.LiteralType,
    SyntaxKind.StringLiteral,
    SyntaxKind.StringLiteral,
  ],
  positionIdentifier: { line: 1, column: 7 },
  positionLiteral: { line: 1, column: 15 },
  positionSource: { line: 1, column: 1 },
  containsChild: true,
  containsSelf: true,
  containsOther: true,
  containsOtherFile: false,
  insideAnyValue: true,
  insideAnyOther: false,
  insideAnyEmpty: false,
};

/** @hime5 repo-kit.test.syntax-project.expected-symbol-observations */
const EXPECTED_SYMBOL_OBSERVATIONS = {
  declarations: [SyntaxKind.InterfaceDeclaration],
  moduleDeclarations: [SyntaxKind.SourceFile],
  aliasIsAlias: true,
  targetIsAlias: false,
  resolvedName: "Foo",
  resolvedDeclarations: [SyntaxKind.InterfaceDeclaration],
  symbolAtLocationName: Option.some("Foo"),
  symbolAtName: Option.some("Foo"),
};

/** @hime5 repo-kit.test.syntax-project.expected-referenced-observations */
const EXPECTED_REFERENCED_OBSERVATIONS = {
  symbolAtLocationLiteral: Option.none(),
  symbolAtLiteral: Option.none(),
  referencedValue: ["value"],
  referencedLiteral: [],
};

/** @hime5 repo-kit.test.syntax-project.expected-declaration-observations */
const EXPECTED_DECLARATION_OBSERVATIONS = {
  isTypeDeclarationInterface: true,
  isTypeDeclarationEnum: true,
  isTypeDeclarationClass: false,
  isTypeDeclarationVariable: false,
  declaresATypeInterface: true,
  declaresATypeClass: true,
  declaresATypeVariable: false,
  declaresATypeEmpty: false,
  carriesTag: true,
  carriesTagOther: false,
  carriesTagEmpty: false,
  isGenericLocal: true,
  isGenericAlias: true,
  isGenericInterface: false,
  isGenericClass: false,
};

/** @hime5 repo-kit.test.syntax-project.expected-module-observations */
const EXPECTED_MODULE_OBSERVATIONS = {
  propertyNames: ["first", "second"],
  emptyPropertyNames: [],
  importLiteral: Option.some("./foo.js"),
  exportLiteral: Option.some("./bar.js"),
  variableLiteral: Option.none(),
  importModule: Option.some("./foo.js"),
  exportModule: Option.some("./bar.js"),
  variableModule: Option.none(),
  importedModules: ["./foo.js", "./foo.js", "./bar.js", "dep"],
  fooImports: [],
};

/** @hime5 repo-kit.test.syntax-project.reads-nodes-and-containments */
const readsNodesAndContainments = Effect.gen(function* readsNodesAndContainments() {
  const { config, workspace } = yield* syntaxFixture;
  const observed = yield* withProject(workspace)(config)((project) => {
    const main = mainOf(project);
    const foo = fooOf(project);
    const position = positionOfSource(project);
    const positionVariables = variableStatements(position);
    const valueStatement = Option.getOrThrow(Arr.head(positionVariables));
    const otherStatement = Option.getOrThrow(Arr.get(positionVariables, SECOND_INDEX));
    const valueIdentifier = identifierNamed(valueStatement, "value");
    const numericLiteral = numericLiteralOf(valueStatement);
    const fooClass = fooClassOf(foo);
    return Effect.succeed({
      childrenKinds: pipe(
        childrenOf(main),
        Arr.map((node) => node.kind),
        Arr.take(KIND_COUNT),
      ),
      statementKinds: pipe(
        main.statements,
        Arr.map((node) => node.kind),
        Arr.take(KIND_COUNT),
      ),
      numericChildren: childrenOf(numericLiteral),
      identifierDescendants: descendantsOf(fooInterfaceOf(foo).name),
      descendants: pipe(
        descendantsOf(fooClass),
        Arr.map((node) => node.kind),
      ),
      positionIdentifier: positionOf(valueIdentifier),
      positionLiteral: positionOf(numericLiteral),
      positionSource: positionOf(position),
      containsChild: contains(valueStatement)(valueIdentifier),
      containsSelf: contains(valueStatement)(valueStatement),
      containsOther: contains(valueStatement)(numericLiteral),
      containsOtherFile: contains(valueStatement)(fooInterfaceOf(foo)),
      insideAnyValue: isInsideAny([valueStatement])(valueIdentifier),
      insideAnyOther: isInsideAny([otherStatement])(valueIdentifier),
      insideAnyEmpty: isInsideAny([])(valueIdentifier),
    });
  });

  expect(Option.getOrThrow(observed)).toStrictEqual(EXPECTED_NODE_OBSERVATIONS);
});

/** @hime5 repo-kit.test.syntax-project.reads-symbols-and-references */
const readsSymbolsAndReferences = Effect.gen(function* readsSymbolsAndReferences() {
  const { config, workspace } = yield* syntaxFixture;
  const observed = yield* withProject(workspace)(config)((project) => {
    const main = mainOf(project);
    const foo = fooOf(project);
    const firstImport = importOf(main);
    const importFooName = identifierNamed(firstImport, "Foo");
    const fooInterface = fooInterfaceOf(foo);
    const aliasSymbol = Option.getOrThrow(symbolAtLocation(project.checker)(importFooName));
    const targetSymbol = Option.getOrThrow(symbolAtLocation(project.checker)(fooInterface.name));
    const resolvedTarget = resolvedSymbol(project.checker)(aliasSymbol);
    const moduleSymbol = Option.getOrThrow(
      Option.fromUndefinedOr(project.checker.getSymbolOfSourceFile(main.fileName)),
    );
    return Effect.succeed({
      declarations: pipe(
        declarationsOf(targetSymbol),
        Arr.map((declaration) => declaration.kind),
      ),
      moduleDeclarations: pipe(
        declarationsOf(moduleSymbol),
        Arr.map((declaration) => declaration.kind),
      ),
      aliasIsAlias: isAliasSymbol(aliasSymbol),
      targetIsAlias: isAliasSymbol(targetSymbol),
      resolvedName: resolvedTarget.name,
      resolvedDeclarations: pipe(
        declarationsOf(resolvedTarget),
        Arr.map((declaration) => declaration.kind),
      ),
      symbolAtLocationName: Option.map(
        symbolAtLocation(project.checker)(importFooName),
        (symbol) => symbol.name,
      ),
      symbolAtName: Option.map(symbolAt(project.checker)(importFooName), (symbol) => symbol.name),
    });
  });

  expect(Option.getOrThrow(observed)).toStrictEqual(EXPECTED_SYMBOL_OBSERVATIONS);
});

/** @hime5 repo-kit.test.syntax-project.reads-referenced-symbols */
const readsReferencedSymbols = Effect.gen(function* readsReferencedSymbols() {
  const { config, workspace } = yield* syntaxFixture;
  const observed = yield* withProject(workspace)(config)((project) => {
    const valueStatement = valueStatementOf(project);
    const numericLiteral = numericLiteralOf(valueStatement);
    return Effect.succeed({
      symbolAtLocationLiteral: symbolAtLocation(project.checker)(numericLiteral),
      symbolAtLiteral: symbolAt(project.checker)(numericLiteral),
      referencedValue: namesOfSymbols(referencedSymbols(project.checker)(valueStatement)),
      referencedLiteral: namesOfSymbols(referencedSymbols(project.checker)(numericLiteral)),
    });
  });

  expect(Option.getOrThrow(observed)).toStrictEqual(EXPECTED_REFERENCED_OBSERVATIONS);
});

/** @hime5 repo-kit.test.syntax-project.reads-external-declarations */
const readsExternalDeclarations = Effect.gen(function* readsExternalDeclarations() {
  const { config, workspace } = yield* syntaxFixture;
  const observed = yield* withProject(workspace)(config)((project) => {
    const fooInterface = fooInterfaceOf(fooOf(project));
    const dependency = dependencyOf(project);
    const depInterface = Option.getOrThrow(
      pipe(descendantsOf(dependency), Arr.findFirst(isInterfaceDeclaration)),
    );
    const defaultLibrary = defaultLibOf(project);
    const outsideDefault = Option.match(defaultLibrary, {
      onNone: () => "missing",
      onSome: (file) => isOutsideDeclaration(project.program)(file),
    });
    return Effect.succeed({
      externalOwn: isExternalDeclaration(project.program)(fooInterface),
      externalDep: isExternalDeclaration(project.program)(depInterface),
      outsideOwn: isOutsideDeclaration(project.program)(fooInterface),
      outsideDep: isOutsideDeclaration(project.program)(depInterface),
      outsideDefault,
    });
  });

  expect(Option.getOrThrow(observed)).toStrictEqual({
    externalOwn: false,
    externalDep: true,
    outsideOwn: false,
    outsideDep: true,
    outsideDefault: true,
  });
});

/** @hime5 repo-kit.test.syntax-project.reads-declaration-kinds-and-tags */
const readsDeclarationKindsAndTags = Effect.gen(function* readsDeclarationKindsAndTags() {
  const { config, workspace } = yield* syntaxFixture;
  const observed = yield* withProject(workspace)(config)((project) => {
    const main = mainOf(project);
    const foo = fooOf(project);
    const interfaces = mainInterfaces(main);
    const tagged = interfaceNamed(interfaces, "Tagged");
    const genericLocal = interfaceNamed(interfaces, "GenericLocal");
    const fooNodesOf = fooNodes(foo);
    return Effect.succeed({
      isTypeDeclarationInterface: isTypeDeclaration(fooNodesOf.fooInterface),
      isTypeDeclarationEnum: isTypeDeclaration(fooNodesOf.fooEnum),
      isTypeDeclarationClass: isTypeDeclaration(fooNodesOf.fooClass),
      isTypeDeclarationVariable: isTypeDeclaration(fooNodesOf.fooVariable),
      declaresATypeInterface: declaresAType([fooNodesOf.fooInterface]),
      declaresATypeClass: declaresAType([fooNodesOf.fooClass]),
      declaresATypeVariable: declaresAType([fooNodesOf.fooVariable]),
      declaresATypeEmpty: declaresAType([]),
      carriesTag: carriesTag("Tagged")([tagged]),
      carriesTagOther: carriesTag("Other")([tagged]),
      carriesTagEmpty: carriesTag("Tagged")([]),
      isGenericLocal: isGenericDeclaration(genericLocal),
      isGenericAlias: isGenericDeclaration(fooNodesOf.fooGeneric),
      isGenericInterface: isGenericDeclaration(fooNodesOf.fooInterface),
      isGenericClass: isGenericDeclaration(fooNodesOf.fooClass),
    });
  });

  expect(Option.getOrThrow(observed)).toStrictEqual(EXPECTED_DECLARATION_OBSERVATIONS);
});

/** @hime5 repo-kit.test.syntax-project.reads-properties-and-module-specifiers */
const readsPropertiesAndModuleSpecifiers = Effect.gen(
  function* readsPropertiesAndModuleSpecifiers() {
    const { config, workspace } = yield* syntaxFixture;
    const observed = yield* withProject(workspace)(config)((project) => {
      const main = mainOf(project);
      const foo = fooOf(project);
      const empty = typeAliasNamed(
        pipe(main.statements, Arr.filter(isTypeAliasDeclaration)),
        "Empty",
      );
      const fooNodesOf = fooNodes(foo);
      const firstImport = importOf(main);
      const exportDeclaration = exportOf(main);
      const valueStatement = valueStatementOf(project);
      const fooType = project.checker.getTypeAtLocation(fooNodesOf.fooInterface.name);
      const emptyType = project.checker.getTypeAtLocation(empty.name);
      return Effect.succeed({
        propertyNames: propertyNamesOf(project.checker)(fooType),
        emptyPropertyNames: propertyNamesOf(project.checker)(emptyType),
        importLiteral: Option.map(moduleSpecifierLiteralOf(firstImport), (literal) => literal.text),
        exportLiteral: Option.map(
          moduleSpecifierLiteralOf(exportDeclaration),
          (literal) => literal.text,
        ),
        variableLiteral: moduleSpecifierLiteralOf(valueStatement),
        importModule: moduleSpecifierOf(firstImport),
        exportModule: moduleSpecifierOf(exportDeclaration),
        variableModule: moduleSpecifierOf(valueStatement),
        importedModules: importedModulesOf(main),
        fooImports: importedModulesOf(foo),
      });
    });

    expect(Option.getOrThrow(observed)).toStrictEqual(EXPECTED_MODULE_OBSERVATIONS);
  },
);

layer(fixtureLayer)("syntax", (it) => {
  it.effect("reads nodes and containments", () => readsNodesAndContainments);

  it.effect("reads symbols and references", () => readsSymbolsAndReferences);

  it.effect("reads referenced symbols", () => readsReferencedSymbols);

  it.effect("reads external declarations", () => readsExternalDeclarations);

  it.effect("reads declaration kinds and tags", () => readsDeclarationKindsAndTags);

  it.effect("reads properties and module specifiers", () => readsPropertiesAndModuleSpecifiers);
});
