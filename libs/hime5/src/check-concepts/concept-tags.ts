import {
  getJSDocTags,
  isIdentifier,
  isInterfaceDeclaration,
  isSourceFile,
  isTypeAliasDeclaration,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
  SignatureKind,
  SyntaxKind,
} from "@r_masseater/repo-kit/compiler";
import type {
  Checker,
  InterfaceDeclaration,
  Node,
  SourceFile,
  Type,
  TypeAliasDeclaration,
  VariableDeclaration,
  VariableDeclarationList,
} from "@r_masseater/repo-kit/compiler";
import { problemAt } from "@r_masseater/repo-kit/problem";
import type { Problem, RuleName } from "@r_masseater/repo-kit/problem";
import { descendantsOf } from "@r_masseater/repo-kit/syntax";
import { parse as parseJsdoc } from "comment-parser";
import type { Spec } from "comment-parser";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import { CONCEPT_TAG } from "#/tool-name.ts";

/** @hime5 hime5.concept-tags.annotated */
export interface Annotated {
  readonly node: Node;
  readonly conceptId: string;
  readonly description: string;
}

/** @hime5 hime5.concept-tags.owner-tag */
export const OWNER_TAG = CONCEPT_TAG;

/** @hime5 hime5.concept-tags.rule */
export const CONCEPT_TAG_RULE: RuleName = "concept-tag";

const ownerTagsIn = (block: Node): readonly Spec[] =>
  pipe(
    parseJsdoc(block.getText()),
    Arr.flatMap(({ tags }) => tags),
    Arr.filter(({ tag }) => tag === OWNER_TAG),
  );

export const annotationsOf = (node: Node): readonly Annotated[] =>
  pipe(
    getJSDocTags(node),
    Arr.filter((tag) => tag.tagName.text === OWNER_TAG),
    Arr.map(({ parent }) => parent),
    Arr.dedupeWith((left, right) => left === right),
    Arr.flatMap(ownerTagsIn),
    Arr.map(({ name, type, description }) => ({
      node,
      conceptId: name,
      description: Arr.join(Arr.filter([type, description], Str.isNonEmpty), " "),
    })),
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

/** @hime5 hime5.concept-tags.tag-form */
const TAG_FORM = `/** @${OWNER_TAG} <concept-id> */`;

/** @hime5 hime5.concept-tags.module-type */
export type ModuleType = InterfaceDeclaration | TypeAliasDeclaration;

const hasTypeParameters = (node: ModuleType): boolean =>
  Arr.isReadonlyArrayNonEmpty(Arr.fromIterable(node.typeParameters ?? []));

export const isModuleType = (node: Node): node is ModuleType =>
  (isInterfaceDeclaration(node) || isTypeAliasDeclaration(node)) &&
  isSourceFile(node.parent) &&
  !hasTypeParameters(node);

const queriesAValue = (node: Node): boolean =>
  pipe(
    Arr.prepend(descendantsOf(node), node),
    Arr.some((part) => part.kind === SyntaxKind.TypeQuery),
  );

export const isDerivedType = (node: ModuleType): boolean =>
  isTypeAliasDeclaration(node) && queriesAValue(node.type);

const tagProblemOf = (
  declaration: VariableDeclaration | ModuleType,
  missing: string,
): Option.Option<string> => {
  const name = declaration.name.getText();
  const annotations = annotationsOf(declaration);
  if (Arr.isReadonlyArrayEmpty(annotations)) {
    return Option.some(`${name} ${missing} Write ${TAG_FORM} on the line above it.`);
  }
  if (
    pipe(
      annotations,
      Arr.some(({ description }) => Str.isNonEmpty(description)),
    )
  ) {
    return Option.some(
      `The concept tag of ${name} has a description. Write ${TAG_FORM} with nothing after the id, and let the id name what the value means.`,
    );
  }
  return Option.none();
};

export const untaggedConstantsIn =
  (checker: Checker) =>
  (sourceFile: SourceFile): readonly Problem[] =>
    pipe(
      sourceFile.statements,
      Arr.fromIterable,
      Arr.filter((statement) => isVariableStatement(statement)),
      Arr.flatMap((statement) => Arr.fromIterable(statement.declarationList.declarations)),
      Arr.filter((declaration) => isModuleConst(declaration)),
      Arr.filter((declaration) => holdsValue(checker)(declaration)),
      Arr.map((declaration) =>
        Option.map(tagProblemOf(declaration, "holds a value, so it names a concept."), (message) =>
          problemAt({ rule: CONCEPT_TAG_RULE, message })(declaration),
        ),
      ),
      Arr.getSomes,
    );

const typeProblemOf = (declaration: ModuleType): Option.Option<string> => {
  if (!isDerivedType(declaration)) {
    return tagProblemOf(
      declaration,
      "is a type that no value derives, so it names a concept of its own.",
    );
  }
  if (Arr.isReadonlyArrayEmpty(annotationsOf(declaration))) {
    return Option.none();
  }
  return Option.some(
    `${declaration.name.getText()} is derived from a value with typeof, so its concept belongs to that value's constant. Remove the @${OWNER_TAG} tag from the type.`,
  );
};

export const untaggedTypesIn = (sourceFile: SourceFile): readonly Problem[] =>
  pipe(
    sourceFile.statements,
    Arr.fromIterable,
    Arr.filter((statement) => isModuleType(statement)),
    Arr.map((declaration) =>
      Option.map(typeProblemOf(declaration), (message) =>
        problemAt({ rule: CONCEPT_TAG_RULE, message })(declaration),
      ),
    ),
    Arr.getSomes,
  );
