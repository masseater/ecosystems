import {
  getNameOfDeclaration,
  isClassDeclaration,
  isElementAccessExpression,
  isIdentifier,
  isInterfaceDeclaration,
  isPropertyAccessExpression,
  isSignatureDeclaration,
  isTypeAliasDeclaration,
} from "@r_masseater/repo-kit/compiler";
import type {
  Checker,
  ClassDeclaration,
  Declaration,
  Expression,
  InterfaceDeclaration,
  Node,
  Program,
  SignatureDeclaration,
  SourceFile,
  Type,
} from "@r_masseater/repo-kit/compiler";
import { isObjectType } from "@r_masseater/repo-kit/project";
import {
  declarationsOf,
  descendantsOf,
  isExternalDeclaration,
  packageOf,
  symbolAt,
} from "@r_masseater/repo-kit/syntax";
import { Array as Arr, Option, pipe } from "effect";

import { sameProperty } from "./property-match.ts";
import type { OpenTypeIds } from "./property-match.ts";
import { annotationOf, slotOf } from "./slots.ts";

/** @hime5 hime5.shape-flows.shape-flow */
export interface ShapeFlow {
  readonly declaration: Node;
  readonly target: string;
}

/** @hime5 hime5.shape-flows.shape-flow-context */
export interface ShapeFlowContext {
  readonly checker: Checker;
  readonly program: Program;
  readonly open: OpenTypeIds;
  readonly minimumProperties: number;
}

const isNamedContainer = (
  node: Node,
): node is SignatureDeclaration | InterfaceDeclaration | ClassDeclaration =>
  isSignatureDeclaration(node) || isInterfaceDeclaration(node) || isClassDeclaration(node);

const isFlowSource = (node: Node): node is Expression =>
  isIdentifier(node) || isPropertyAccessExpression(node) || isElementAccessExpression(node);

const shapeDeclarationOf =
  (checker: Checker) =>
  (expression: Expression): Option.Option<Node> => {
    const type = checker.getTypeAtLocation(expression);
    const fromSymbol = Option.fromUndefinedOr(type.getSymbol()).pipe(
      Option.flatMap((symbol) =>
        Arr.findFirst(
          declarationsOf(symbol),
          (decl) => isInterfaceDeclaration(decl) || isTypeAliasDeclaration(decl),
        ),
      ),
    );
    if (Option.isSome(fromSymbol)) {
      return fromSymbol;
    }
    const fromAlias = Option.fromUndefinedOr(type.getAliasSymbol()).pipe(
      Option.flatMap((alias) => Arr.findFirst(declarationsOf(alias), isTypeAliasDeclaration)),
    );
    if (Option.isSome(fromAlias)) {
      return fromAlias;
    }
    return symbolAt(checker)(expression).pipe(
      Option.flatMap((symbol) => Option.fromUndefinedOr(symbol.valueDeclaration)),
      Option.flatMap((handle) => Option.fromUndefinedOr(handle.resolve())),
      Option.flatMap(annotationOf),
      Option.flatMap((annotation) =>
        Option.fromUndefinedOr(checker.getTypeFromTypeNode(annotation).getAliasSymbol()).pipe(
          Option.flatMap((alias) => Arr.findFirst(declarationsOf(alias), isTypeAliasDeclaration)),
        ),
      ),
    );
  };

const matchesSlotShape =
  ({ checker, open, minimumProperties }: ShapeFlowContext) =>
  (localType: Type, slotType: Type): boolean => {
    if (!isObjectType(checker)(localType) || !isObjectType(checker)(slotType)) {
      return false;
    }
    const locals = checker.getPropertiesOfType(localType);
    if (locals.length < minimumProperties) {
      return false;
    }
    return pipe(
      Arr.zip(locals, checker.getTypeOfSymbol(locals)),
      Arr.every(([local, localPropType]) =>
        Option.fromUndefinedOr(checker.getPropertyOfType(slotType, local.name)).pipe(
          Option.exists((libraryProp) =>
            sameProperty({ checker, open })(localPropType, libraryProp),
          ),
        ),
      ),
    );
  };

const describeSlot = (slot: Declaration): string => {
  const owner = Option.liftPredicate(slot.parent, isNamedContainer).pipe(
    Option.flatMap((container) => Option.fromUndefinedOr(getNameOfDeclaration(container))),
    Option.map((name) => ` of ${name.getText()}`),
    Option.getOrElse(() => ""),
  );
  const name = Option.fromUndefinedOr(getNameOfDeclaration(slot)).pipe(
    Option.map((found) => found.getText()),
    Option.getOrElse(() => "value"),
  );
  return `${name}${owner} from ${packageOf(slot.getSourceFile().fileName)}`;
};

const flowOf =
  (context: ShapeFlowContext) =>
  (expression: Expression): Option.Option<ShapeFlow> =>
    slotOf(context.checker)(expression).pipe(
      Option.filter((slot) => isExternalDeclaration(context.program)(slot)),
      Option.flatMap((slot) => {
        const slotType = context.checker.getTypeAtLocation(slot);
        const localType = context.checker.getTypeAtLocation(expression);
        if (!matchesSlotShape(context)(localType, slotType)) {
          return Option.none();
        }
        return shapeDeclarationOf(context.checker)(expression).pipe(
          Option.map((declaration) => ({ declaration, target: describeSlot(slot) })),
        );
      }),
    );

export const shapeFlowsIn =
  (context: ShapeFlowContext) =>
  (sourceFile: SourceFile): readonly ShapeFlow[] =>
    Arr.getSomes(
      pipe(
        descendantsOf(sourceFile),
        Arr.filter((node) => isFlowSource(node)),
        Arr.map((node) => flowOf(context)(node)),
      ),
    );
