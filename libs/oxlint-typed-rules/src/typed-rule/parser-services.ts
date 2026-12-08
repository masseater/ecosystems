import { Array as Arr, Function as Fn, Option, Predicate, pipe } from "effect";
import { SyntaxKind } from "tsrs/ast";
import type { Node, SourceFile } from "tsrs/ast";
import type { Context, Location, Range } from "vite-plus/lint/plugins";

import type { CompatSymbol } from "#/compat-symbol.ts";
import type { CompatType } from "#/compat-type.ts";
import type { CompatProgram } from "#/compat.ts";
import { lazily } from "#/memo.ts";

/** Any syntax node located by its start and end offsets. */
export interface RangedNode {
  readonly range: Readonly<Range>;
}

/** ESTree-shaped node with its kind, offsets and line and column location. */
export interface MappedNode {
  readonly type: string;
  readonly range: Readonly<Range>;
  readonly loc: Location;
}

/** typescript-eslint compatible services that let rules ask the type checker about ESTree nodes. */
export interface ParserServices {
  readonly program: CompatProgram;
  readonly esTreeNodeToTSNodeMap: { readonly get: (node: RangedNode) => Node };
  readonly tsNodeToESTreeNodeMap: {
    readonly get: (node: Node) => MappedNode | undefined;
  };
  readonly getTypeAtLocation: (node: RangedNode) => CompatType;
  readonly getSymbolAtLocation: (node: RangedNode) => CompatSymbol | undefined;
}

/** Lint context, compiled program and parsed source of the file being linted. */
export interface FileProgram {
  readonly context: Context;
  readonly program: CompatProgram;
  readonly sourceFile: SourceFile;
}

/** Tells whether a TypeScript node encloses an offset range. */
const covers = (node: Node, [start, end]: Readonly<Range>): boolean =>
  node.getStart() <= start && node.end >= end;

/** Tells whether a TypeScript node starts and ends exactly at an offset range. */
const spans = (node: Node, [start, end]: Readonly<Range>): boolean =>
  node.getStart() === start && node.end === end;

/** Finds the deepest TypeScript node matching a range exactly, or the file when none does. */
const innermostSpanning = (sourceFile: SourceFile, range: Readonly<Range>): Node => {
  const visit = (node: Node, found: Node): Node => {
    if (!covers(node, range)) {
      return found;
    }
    const matched = Option.liftPredicate(node, (candidate) => spans(candidate, range)).pipe(
      Option.getOrElse(() => found),
    );
    return Option.fromNullishOr(
      node.forEachChild((child) =>
        Option.liftPredicate(visit(child, matched), (deeper) => deeper !== matched).pipe(
          Option.getOrUndefined,
        ),
      ),
    ).pipe(Option.getOrElse(() => matched));
  };
  return visit(sourceFile, sourceFile);
};

/** Builds an ESTree-shaped stand-in for a TypeScript node that has no ESTree counterpart. */
const toMappedNode = ({ context }: FileProgram, node: Node): MappedNode => {
  const start = node.getStart();
  return {
    type: SyntaxKind[node.kind],
    range: [start, node.end],
    loc: {
      start: context.sourceCode.getLocFromIndex(start),
      end: context.sourceCode.getLocFromIndex(node.end),
    },
  };
};

/** Map key for an offset range. */
const rangeKey = ([start, end]: Readonly<Range>): string => `${String(start)}:${String(end)}`;

/** Tells whether a value is an ESTree node with a kind and an offset range. */
const isRangedNode = (value: unknown): value is MappedNode =>
  Predicate.hasProperty(value, "type") &&
  Predicate.isString(value.type) &&
  Predicate.hasProperty(value, "range") &&
  Arr.isArray(value.range);

/** Collects the child ESTree nodes found under the given visitor keys. */
const childNodesOf = (node: MappedNode, keys: readonly string[]): readonly MappedNode[] =>
  pipe(
    keys,
    Arr.flatMap((key) =>
      pipe(
        Option.liftPredicate(node, Predicate.hasProperty(key)),
        Option.match({ onNone: () => [], onSome: (found) => Arr.ensure(found[key]) }),
      ),
    ),
    Arr.filter(isRangedNode),
  );

/** Indexes every ESTree node of the file by its offset range. */
const esTreeIndex = ({ context }: FileProgram): ReadonlyMap<string, MappedNode> => {
  const index = new Map<string, MappedNode>();
  const { visitorKeys } = context.sourceCode;
  const visit = (node: MappedNode): void => {
    const key = rangeKey(node.range);
    index.getOrInsert(key, node);
    for (const child of childNodesOf(node, visitorKeys[node.type] ?? [])) {
      visit(child);
    }
  };
  visit(context.sourceCode.ast);
  return index;
};

/**
 * Builds typed-rule parser services for one file by mapping between ESTree and TypeScript nodes
 * through their offsets.
 */
export const createParserServices = (file: FileProgram): ParserServices => {
  const esTreeNodes = lazily(() => esTreeIndex(file));
  const toTSNode = Fn.memoize((node: RangedNode) => innermostSpanning(file.sourceFile, node.range));
  const checker = file.program.getTypeChecker();
  const toESTreeNode = (node: Node): MappedNode => {
    const key = rangeKey([node.getStart(), node.end]);
    return Option.fromNullishOr(esTreeNodes().get(key)).pipe(
      Option.getOrElse(() => toMappedNode(file, node)),
    );
  };
  return {
    program: file.program,
    esTreeNodeToTSNodeMap: { get: toTSNode },
    getTypeAtLocation: (node) => checker.getTypeAtLocation(toTSNode(node)),
    getSymbolAtLocation: (node) => checker.getSymbolAtLocation(toTSNode(node)),
    tsNodeToESTreeNodeMap: {
      get: (node) =>
        Option.liftPredicate(
          node,
          (candidate) => candidate.getSourceFile().fileName === file.sourceFile.fileName,
        ).pipe(Option.map(toESTreeNode), Option.getOrUndefined),
    },
  };
};
