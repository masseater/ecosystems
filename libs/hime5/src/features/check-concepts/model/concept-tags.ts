import {
  getJSDocTags,
  getTextOfJSDocComment,
  isIdentifier,
  isSourceFile,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
  SignatureKind,
  SyntaxKind,
} from "@r_masseater/repo-kit/compiler";
import type {
  Checker,
  Node,
  SourceFile,
  Type,
  VariableDeclaration,
  VariableDeclarationList,
} from "@r_masseater/repo-kit/compiler";
import { problemAt } from "@r_masseater/repo-kit/problem";
import type { Problem, RuleName } from "@r_masseater/repo-kit/problem";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import { CONCEPT_TAG } from "#/shared/lib/tool-name.ts";

export interface Annotated {
  readonly node: Node;
  readonly conceptId: string;
}

export const OWNER_TAG = CONCEPT_TAG;
export const CONCEPT_TAG_RULE: RuleName = "concept-tag";
export const annotationsOf = (node: Node): readonly Annotated[] =>
  pipe(
    getJSDocTags(node),
    Arr.filter((tag) => tag.tagName.text === OWNER_TAG),
    Arr.map((tag) => ({ node, conceptId: Str.trim(getTextOfJSDocComment(tag.comment) ?? "") })),
  );

const isConstList = (list: VariableDeclarationList): boolean =>
  Option.fromUndefinedOr(list.getFirstToken()).pipe(
    Option.exists((token) => token.kind === SyntaxKind.ConstKeyword),
  );

const isModuleStatementList = (list: VariableDeclarationList): boolean =>
  isVariableStatement(list.parent) && isSourceFile(list.parent.parent);

const isAmbientStatement = ({ parent }: VariableDeclarationList): boolean =>
  isVariableStatement(parent) &&
  pipe(
    Arr.fromIterable(parent.modifiers ?? []),
    Arr.some((modifier) => modifier.kind === SyntaxKind.DeclareKeyword),
  );

const isModuleConstList = (node: Node): node is VariableDeclarationList =>
  isVariableDeclarationList(node) &&
  isModuleStatementList(node) &&
  isConstList(node) &&
  !isAmbientStatement(node);

export const isModuleConst = (node: Node): node is VariableDeclaration =>
  isVariableDeclaration(node) && isIdentifier(node.name) && isModuleConstList(node.parent);

const isCallable =
  (checker: Checker) =>
  (type: Type): boolean =>
    Arr.isReadonlyArrayNonEmpty(checker.getSignaturesOfType(type, SignatureKind.Call)) ||
    Arr.isReadonlyArrayNonEmpty(checker.getSignaturesOfType(type, SignatureKind.Construct));

const holdsValue =
  (checker: Checker) =>
  (declaration: VariableDeclaration): boolean =>
    !isCallable(checker)(checker.getTypeAtLocation(declaration.name));

const isUntagged = (declaration: VariableDeclaration): boolean =>
  Arr.isReadonlyArrayEmpty(annotationsOf(declaration));

export const untaggedConstantsIn =
  (checker: Checker) =>
  (sourceFile: SourceFile): readonly Problem[] =>
    pipe(
      sourceFile.statements,
      Arr.fromIterable,
      Arr.filter((statement) => isVariableStatement(statement)),
      Arr.flatMap((statement) => Arr.fromIterable(statement.declarationList.declarations)),
      Arr.filter((declaration) => isModuleConst(declaration)),
      Arr.filter((declaration) => isUntagged(declaration) && holdsValue(checker)(declaration)),
      Arr.map((declaration) =>
        problemAt({
          rule: CONCEPT_TAG_RULE,
          message: `${declaration.name.getText()} holds a value, so it names a concept. Write the concept id above it as /** @${OWNER_TAG} <concept-id> */, and reuse the id of the concept it already belongs to when there is one.`,
        })(declaration),
      ),
    );
