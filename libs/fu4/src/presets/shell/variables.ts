import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { fieldOf } from "#/presets/syntax/index.ts";

import { isAppending, targetOf } from "./assignment.ts";
import { findingAt, report } from "./finding.ts";
import type { State } from "./finding.ts";
import { INTERNAL_VARIABLES } from "./internal-variables.ts";
import { ancestors, keywordOf, parentOf, sameNode } from "./node.ts";
import { hasAllexport } from "./options.ts";
import { commandWrites, descriptorOf } from "./writes.ts";

/** @hime5 fu4.variables.named-kinds Syntax node kinds whose name field is the target of an assignment. */
const NAMED = new Set(["variable_assignment", "subscript"]);

/** @hime5 fu4.variables.flag-offset Length of the leading dash, or count of leading operands, skipped when reading declaration flags and test operands. */
const FLAG = 1;

const declarationFlags = (node: SyntaxNode): string =>
  pipe(
    node.namedChildren,
    Arr.filter((child) => child.type === "word" && Str.startsWith("-")(child.text)),
    Arr.map((child) => Str.slice(FLAG)(child.text)),
    Arr.join(""),
  );

const isAssignmentOnly = (command: SyntaxNode): boolean =>
  Option.exists(fieldOf("name")(command), (name) =>
    pipe(
      name.children,
      Arr.some((child) => child.isMissing),
    ),
  );

const isExportingDeclaration = (node: SyntaxNode): boolean =>
  keywordOf(node) === "export" || Str.includes("x")(declarationFlags(node));

const isExported = (node: SyntaxNode): boolean =>
  Option.exists(
    parentOf(node),
    (parent) =>
      (parent.type === "command" && !isAssignmentOnly(parent)) ||
      (parent.type === "declaration_command" && isExportingDeclaration(parent)),
  );

const assignedName = (node: SyntaxNode): Option.Option<string> =>
  pipe(
    targetOf(node),
    Option.map(({ name }) => name),
    Option.filter((name) => !Str.startsWith("_")(name)),
  );

export const checkAssignment =
  (state: State) =>
  (node: SyntaxNode): void => {
    if (isExported(node)) {
      return;
    }
    if (isAppending(node)) {
      for (const name of Option.toArray(assignedName(node))) {
        state.use(name);
      }
      return;
    }
    for (const name of Option.toArray(assignedName(node))) {
      state.assign(findingAt({ state, code: "unusedVariable" })(node, name));
    }
  };

const isAssignedName = (node: SyntaxNode): boolean =>
  Option.exists(
    parentOf(node),
    (parent) =>
      NAMED.has(parent.type) &&
      Option.exists(fieldOf("name")(parent), sameNode(node)) &&
      (parent.type === "variable_assignment" ||
        Option.exists(parentOf(parent), (grand) => grand.type === "variable_assignment")),
  );

const isLoopVariable = (node: SyntaxNode): boolean =>
  node.field === "variable" &&
  Option.exists(parentOf(node), (parent) => parent.type === "for_statement");

export const checkName =
  (state: State) =>
  (node: SyntaxNode): void => {
    if (isAssignedName(node) || isLoopVariable(node)) {
      return;
    }
    const declaration = pipe(
      parentOf(node),
      Option.filter((parent) => parent.type === "declaration_command"),
    );
    if (Option.isSome(declaration) && !isExportingDeclaration(declaration.value)) {
      state.assign(findingAt({ state, code: "unusedVariable" })(node, node.text));
      return;
    }
    state.use(node.text);
  };

export const checkDeclaration =
  (state: State) =>
  (node: SyntaxNode): void => {
    const inFunction = pipe(
      ancestors(node),
      Arr.some((parent) => parent.type === "function_definition"),
    );
    if (Str.startsWith("local")(node.text) && !inFunction) {
      report({ state, code: "localOutsideFunction" })(node);
    }
  };

/** @hime5 fu4.variables.declaring-builtins Builtins that declare variables and whose own exit status hides that of a command substitution in the value. */
const DECLARING = new Set(["local", "declare", "export", "readonly", "typeset"]);

/** @hime5 fu4.variables.scoped-builtins Declaration builtins that make a function-local variable unless given the g flag. */
const SCOPED = new Set(["local", "declare", "typeset"]);

/** @hime5 fu4.variables.substitution-kinds Node kinds that run a command whose exit status a declaration would mask. */
const SUBSTITUTIONS = new Set(["command_substitution"]);

/** @hime5 fu4.variables.compound-word-kinds Compound word node kinds searched for a nested command substitution. */
const WORDS = new Set(["string", "concatenation"]);

const hasSubstitution = (node: SyntaxNode): boolean =>
  SUBSTITUTIONS.has(node.type) ||
  (WORDS.has(node.type) && pipe(node.namedChildren, Arr.some(hasSubstitution)));

const isInFunction = (node: SyntaxNode): boolean =>
  pipe(
    ancestors(node),
    Arr.some((parent) => parent.type === "function_definition"),
  );

const isLocalReadonly = (node: SyntaxNode, keyword: string): boolean => {
  const flags = declarationFlags(node);
  const local = !Str.includes("g")(flags) && SCOPED.has(keyword) && isInFunction(node);
  return local && (keyword === "readonly" || Str.includes("r")(flags));
};

export const checkMaskedReturns =
  (state: State) =>
  (node: SyntaxNode): void => {
    const keyword = keywordOf(node);
    if (!DECLARING.has(keyword) || isLocalReadonly(node, keyword)) {
      return;
    }
    const masked = pipe(
      node.namedChildren,
      Arr.filter(
        (child) =>
          child.type === "variable_assignment" &&
          Option.exists(fieldOf("value")(child), hasSubstitution),
      ),
    );
    for (const child of masked) {
      report({ state, code: "maskedReturn" })(child);
    }
  };

export const checkLoopVariable =
  (state: State) =>
  (node: SyntaxNode): void => {
    for (const variable of Option.toArray(fieldOf("variable")(node))) {
      state.assign(findingAt({ state, code: "unusedVariable" })(node, variable.text));
    }
  };

export const checkCommandWrites =
  (state: State) =>
  (node: SyntaxNode): void => {
    for (const write of commandWrites(node)) {
      if (Option.isSome(descriptorOf(write.node))) {
        state.use(write.name);
      } else {
        state.assign(findingAt({ state, code: "unusedVariable" })(write.node, write.name));
      }
    }
  };

/** @hime5 fu4.variables.set-test-operators Test operators that check whether a variable is set, so their operand counts as a use. */
const TESTED = new Set(["-v", "-R"]);

/** @hime5 fu4.variables.subscript-name Leading variable name of a test operand, before any array subscript. */
const SUBSCRIPT = /^(?<name>[A-Za-z_]\w*)/u;

export const checkTestUse =
  (state: State) =>
  (node: SyntaxNode): void => {
    const tested = pipe(
      node.children,
      Arr.some((child) => TESTED.has(child.text)),
    );
    if (!tested) {
      return;
    }
    for (const operand of Arr.drop(node.namedChildren, FLAG)) {
      const name = pipe(
        Option.fromNullishOr(SUBSCRIPT.exec(operand.text)),
        Option.flatMap((match) => Option.fromNullishOr(match.groups)),
        Option.flatMap((groups) => Option.fromNullishOr(groups["name"])),
      );
      for (const found of Option.toArray(name)) {
        state.use(found);
      }
    }
  };

const isReportedUnused = (name: string): boolean =>
  !INTERNAL_VARIABLES.has(name) && !Str.startsWith("_")(name);

export const unusedReported = (root: SyntaxNode): ((name: string) => boolean) => {
  if (hasAllexport(root)) {
    return () => false;
  }
  return isReportedUnused;
};
