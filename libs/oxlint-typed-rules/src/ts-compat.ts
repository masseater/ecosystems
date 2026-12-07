import { Array as Arr, Function, Option, Predicate } from "effect";
import { NodeFlags, SyntaxKind } from "tsrs/ast";
import type { Node } from "tsrs/ast";
import {
  isArrayBindingPattern,
  isArrowFunction,
  isBindingElement,
  isCallExpression,
  isClassDeclaration,
  isClassExpression,
  isComputedPropertyName,
  isEnumDeclaration,
  isEnumMember,
  isExpressionStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isImportClause,
  isImportSpecifier,
  isInterfaceDeclaration,
  isIntersectionTypeNode,
  isJsxAttribute,
  isJsxExpression,
  isJsxOpeningElement,
  isJsxSelfClosingElement,
  isMappedTypeNode,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isModuleDeclaration,
  isNamespaceExport,
  isNamespaceExportDeclaration,
  isNamespaceImport,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isParameterDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSourceFile,
  isStringLiteral,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeParameterDeclaration,
  isTypeQueryNode,
  isTypeReferenceNode,
  isUnionTypeNode,
  isVariableDeclaration,
  isVariableStatement,
} from "tsrs/ast/is";
import { JsxEmit, SymbolFlags, TypeFlags } from "tsrs/sync";

/**
 * Syntax kinds TypeScript's own isFunctionLike accepts, which tsrs does not provide.
 * @hime5 oxlint-typed-rules.ts-compat.function-like-kinds
 */
const FUNCTION_LIKE_KINDS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.FunctionDeclaration,
  SyntaxKind.MethodDeclaration,
  SyntaxKind.Constructor,
  SyntaxKind.GetAccessor,
  SyntaxKind.SetAccessor,
  SyntaxKind.FunctionExpression,
  SyntaxKind.ArrowFunction,
  SyntaxKind.MethodSignature,
  SyntaxKind.CallSignature,
  SyntaxKind.JSDocSignature,
  SyntaxKind.ConstructSignature,
  SyntaxKind.IndexSignature,
  SyntaxKind.FunctionType,
  SyntaxKind.ConstructorType,
]);

/**
 * Tells whether a node declares a function, method, accessor or signature, as TypeScript's helper
 * of the same purpose does.
 */
export const isFunctionLike = (node: Node | null | undefined): boolean =>
  Option.fromNullishOr(node).pipe(Option.exists(({ kind }) => FUNCTION_LIKE_KINDS.has(kind)));

/**
 * Visits a node's children until a visitor returns a value, callable with the node first or last.
 */
export const forEachChild: {
  <Result>(visit: (child: Node) => Result | undefined): (node: Node) => Result | undefined;
  <Result>(node: Node, visit: (child: Node) => Result | undefined): Result | undefined;
} = Function.dual(
  (args) =>
    Arr.head(Arr.fromIterable(args)).pipe(Option.exists(Predicate.not(Predicate.isFunction))),
  <Result>(node: Node, visit: (child: Node) => Result | undefined): Result | undefined =>
    node.forEachChild(visit),
);

/**
 * Stand-in for the typescript namespace, built from tsrs, so typed rules written against
 * TypeScript's API run on tsrs.
 * @hime5 oxlint-typed-rules.ts-compat.ts-namespace
 */
export const ts = {
  forEachChild,
  isArrayBindingPattern,
  isArrowFunction,
  isBindingElement,
  isCallExpression,
  isClassDeclaration,
  isClassExpression,
  isComputedPropertyName,
  isEnumDeclaration,
  isEnumMember,
  isExpressionStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isIdentifier,
  isImportClause,
  isImportSpecifier,
  isInterfaceDeclaration,
  isIntersectionTypeNode,
  isJsxAttribute,
  isJsxExpression,
  isJsxOpeningElement,
  isJsxSelfClosingElement,
  isMappedTypeNode,
  isMethodDeclaration,
  isMethodSignature: isMethodSignatureDeclaration,
  isModuleDeclaration,
  isNamespaceExport,
  isNamespaceExportDeclaration,
  isNamespaceImport,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isParameter: isParameterDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isPropertySignature: isPropertySignatureDeclaration,
  isSourceFile,
  isStringLiteral,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeParameterDeclaration,
  isTypeQueryNode,
  isTypeReferenceNode,
  isUnionTypeNode,
  isVariableDeclaration,
  isVariableStatement,
  JsxEmit,
  NodeFlags,
  SymbolFlags,
  SyntaxKind,
  TypeFlags,
} as const;

export {
  isArrayBindingPattern,
  isArrowFunction,
  isBindingElement,
  isCallExpression,
  isClassDeclaration,
  isClassExpression,
  isComputedPropertyName,
  isEnumDeclaration,
  isEnumMember,
  isExpressionStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isImportClause,
  isImportSpecifier,
  isInterfaceDeclaration,
  isIntersectionTypeNode,
  isJsxAttribute,
  isJsxExpression,
  isJsxOpeningElement,
  isJsxSelfClosingElement,
  isMappedTypeNode,
  isMethodDeclaration,
  isMethodSignatureDeclaration as isMethodSignature,
  isModuleDeclaration,
  isNamespaceExport,
  isNamespaceExportDeclaration,
  isNamespaceImport,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isParameterDeclaration as isParameter,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isPropertySignatureDeclaration as isPropertySignature,
  isSourceFile,
  isStringLiteral,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeParameterDeclaration,
  isTypeQueryNode,
  isTypeReferenceNode,
  isUnionTypeNode,
  isVariableDeclaration,
  isVariableStatement,
} from "tsrs/ast/is";
export { NodeFlags, SyntaxKind } from "tsrs/ast";
export { JsxEmit, SymbolFlags, TypeFlags } from "tsrs/sync";
