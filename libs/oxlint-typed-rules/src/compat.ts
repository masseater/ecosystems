import { Array as Arr, Function as Fn, Option, pipe, String as Str } from "effect";
import type { Node, SourceFile } from "tsrs/ast";
import type { Checker, CompilerOptions, Program as NativeProgram, Project } from "tsrs/sync";

import { CompatSymbol } from "./compat-symbol.ts";
import { CompatType } from "./compat-type.ts";

/**
 * Type checker surface that typed lint rules written for the TypeScript compiler API expect, backed
 * by tsrs.
 */
export interface CompatChecker {
  readonly getSymbolAtLocation: (node: Node) => CompatSymbol | undefined;
  readonly getAliasedSymbol: (symbol: CompatSymbol) => CompatSymbol;
  readonly getTypeAtLocation: (node: Node) => CompatType;
  readonly getTypeOfSymbol: (symbol: CompatSymbol) => CompatType;
  readonly getBaseConstraintOfType: (type: CompatType) => CompatType | undefined;
  readonly getAwaitedType: (type: CompatType) => CompatType | undefined;
  readonly getFullyQualifiedName: (symbol: CompatSymbol) => string;
  readonly typeToString: (type: CompatType) => string;
}

/** Program surface that typed lint rules expect, wrapping a tsrs project. */
export interface CompatProgram {
  readonly native: Project;
  readonly getSourceFile: (fileName: string) => SourceFile | undefined;
  readonly getSourceFiles: () => readonly SourceFile[];
  readonly getTypeChecker: () => CompatChecker;
  readonly getCompilerOptions: () => CompilerOptions;
}

/** Adapts a tsrs checker to the compiler API shape, wrapping its symbols and types. */
const compatChecker = (project: Project, checker: Checker): CompatChecker => ({
  getSymbolAtLocation: (node) => CompatSymbol.optional(project, checker.getSymbolAtLocation(node)),
  getAliasedSymbol: (symbol) =>
    CompatSymbol.intern(project, checker.getAliasedSymbol(symbol.native)),
  getTypeAtLocation: (node) => CompatType.intern(project, checker.getTypeAtLocation(node)),
  getTypeOfSymbol: (symbol) => CompatType.intern(project, checker.getTypeOfSymbol(symbol.native)),
  getBaseConstraintOfType: (type) =>
    CompatType.optional(project, checker.getBaseConstraintOfType(type.native)),
  getAwaitedType: (type) => CompatType.optional(project, checker.getAwaitedType(type.native)),
  getFullyQualifiedName: (symbol) => checker.getFullyQualifiedName(symbol.native),
  typeToString: (type) => checker.typeToString(type.native),
});

/** Tells whether a file belongs to the project rather than to dependencies or declarations. */
const isOwnSourceFile = (fileName: string): boolean =>
  !Str.includes("/node_modules/")(fileName) && !Str.endsWith(".d.ts")(fileName);

/** Lists the project's own source files of a program, computed once per program. */
const ownSourceFiles = Fn.memoize((program: NativeProgram): readonly SourceFile[] =>
  pipe(
    program.getSourceFileNames(),
    Arr.filter(isOwnSourceFile),
    Arr.flatMap((fileName) =>
      Option.fromNullishOr(program.getSourceFile(fileName)).pipe(Option.toArray),
    ),
  ),
);

/**
 * Cache of adapted programs so each tsrs program is wrapped only once.
 * @hime5 oxlint-typed-rules.compat.compat-programs
 */
const compatPrograms = new WeakMap<NativeProgram, CompatProgram>();

/** Gives the single compiler API adapter of a tsrs project, creating it on first use. */
export const internProgram = (project: Project): CompatProgram =>
  Option.fromNullishOr(compatPrograms.get(project.program)).pipe(
    Option.getOrElse(() => {
      const { program } = project;
      const checker = compatChecker(project, project.checker);
      const created: CompatProgram = {
        native: project,
        getSourceFile: program.getSourceFile.bind(program),
        getSourceFiles: () => ownSourceFiles(program),
        getTypeChecker: () => checker,
        getCompilerOptions: program.getCompilerOptions.bind(program),
      };
      compatPrograms.set(program, created);
      return created;
    }),
  );
