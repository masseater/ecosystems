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

/**
 * Syntax node kinds whose name field is the target of an assignment.
 * @hime5 fu4.variables.named-kinds
 */
const NAMED = new Set(["variable_assignment", "subscript"]);

/**
 * Length of the leading dash, or count of leading operands, skipped when reading declaration flags
 * and test operands.
 * @hime5 fu4.variables.flag-offset
 */
const FLAG = 1;

/**
 * Collects the option letters passed to a declaration builtin such as declare -rx, without their
 * dashes.
 */
const declarationFlags = (node: SyntaxNode): string =>
  pipe(
    node.namedChildren,
    Arr.filter((child) => child.type === "word" && Str.startsWith("-")(child.text)),
    Arr.map((child) => Str.slice(FLAG)(child.text)),
    Arr.join(""),
  );

/** Tells whether a command consists only of assignments with no command word to run. */
const isAssignmentOnly = (command: SyntaxNode): boolean =>
  Option.exists(fieldOf("name")(command), (name) =>
    pipe(
      name.children,
      Arr.some((child) => child.isMissing),
    ),
  );

/** Tells whether a declaration exports its variables, by the export keyword or an x flag. */
const isExportingDeclaration = (node: SyntaxNode): boolean =>
  keywordOf(node) === "export" || Str.includes("x")(declarationFlags(node));

/**
 * Tells whether an assignment reaches a child process environment, so leaving it unread is not a
 * finding.
 */
const isExported = (node: SyntaxNode): boolean =>
  Option.exists(
    parentOf(node),
    (parent) =>
      (parent.type === "command" && !isAssignmentOnly(parent)) ||
      (parent.type === "declaration_command" && isExportingDeclaration(parent)),
  );

/**
 * Name an assignment writes, skipped when it starts with an underscore by the convention for
 * intentionally unused variables.
 */
const assignedName = (node: SyntaxNode): Option.Option<string> =>
  pipe(
    targetOf(node),
    Option.map(({ name }) => name),
    Option.filter((name) => !Str.startsWith("_")(name)),
  );

/**
 * Records an assignment as a possibly unused variable, or as a use when it appends to an existing
 * value.
 */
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

/** Tells whether a variable name node is the left side of an assignment rather than a read. */
const isAssignedName = (node: SyntaxNode): boolean =>
  Option.exists(
    parentOf(node),
    (parent) =>
      NAMED.has(parent.type) &&
      Option.exists(fieldOf("name")(parent), sameNode(node)) &&
      (parent.type === "variable_assignment" ||
        Option.exists(parentOf(parent), (grand) => grand.type === "variable_assignment")),
  );

/** Tells whether a name node is the iteration variable of a for loop. */
const isLoopVariable = (node: SyntaxNode): boolean =>
  node.field === "variable" &&
  Option.exists(parentOf(node), (parent) => parent.type === "for_statement");

/**
 * Records a variable name either as a read or, inside a non-exporting declaration, as a declared
 * variable that may stay unused.
 */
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

/** Reports local used outside any function, where bash rejects it. */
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

/**
 * Builtins that declare variables and whose own exit status hides that of a command substitution in
 * the value.
 * @hime5 fu4.variables.declaring-builtins
 */
const DECLARING = new Set(["local", "declare", "export", "readonly", "typeset"]);

/**
 * Declaration builtins that make a function-local variable unless given the g flag.
 * @hime5 fu4.variables.scoped-builtins
 */
const SCOPED = new Set(["local", "declare", "typeset"]);

/**
 * Node kinds that run a command whose exit status a declaration would mask.
 * @hime5 fu4.variables.substitution-kinds
 */
const SUBSTITUTIONS = new Set(["command_substitution"]);

/**
 * Compound word node kinds searched for a nested command substitution.
 * @hime5 fu4.variables.compound-word-kinds
 */
const WORDS = new Set(["string", "concatenation"]);

/**
 * Tells whether a value runs a command substitution, directly or inside a string or concatenation.
 */
const hasSubstitution = (node: SyntaxNode): boolean =>
  SUBSTITUTIONS.has(node.type) ||
  (WORDS.has(node.type) && pipe(node.namedChildren, Arr.some(hasSubstitution)));

/** Tells whether a node lies inside a function body. */
const isInFunction = (node: SyntaxNode): boolean =>
  pipe(
    ancestors(node),
    Arr.some((parent) => parent.type === "function_definition"),
  );

/**
 * Tells whether a declaration makes a function-local readonly variable, which cannot be split into
 * declare-then-assign and so is exempt from the masked return check.
 */
const isLocalReadonly = (node: SyntaxNode, keyword: string): boolean => {
  const flags = declarationFlags(node);
  const local = !Str.includes("g")(flags) && SCOPED.has(keyword) && isInFunction(node);
  return local && (keyword === "readonly" || Str.includes("r")(flags));
};

/**
 * Reports declarations whose value comes from a command substitution, since the declaration hides
 * that command's failure.
 */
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

/** Records a for loop's iteration variable as assigned so an unread one can be reported. */
export const checkLoopVariable =
  (state: State) =>
  (node: SyntaxNode): void => {
    for (const variable of Option.toArray(fieldOf("variable")(node))) {
      state.assign(findingAt({ state, code: "unusedVariable" })(node, variable.text));
    }
  };

/**
 * Records variables written by commands such as read or printf -v, as a use when written through a
 * file descriptor and as an assignment otherwise.
 */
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

/**
 * Test operators that check whether a variable is set, so their operand counts as a use.
 * @hime5 fu4.variables.set-test-operators
 */
const TESTED = new Set(["-v", "-R"]);

/**
 * Leading variable name of a test operand, before any array subscript.
 * @hime5 fu4.variables.subscript-name
 */
const SUBSCRIPT = /^(?<name>[A-Za-z_]\w*)/u;

/** Counts the variable named by a -v or -R test as used. */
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

/**
 * Tells whether an unused variable deserves a finding, excluding shell internals and
 * underscore-prefixed names.
 */
const isReportedUnused = (name: string): boolean =>
  !INTERNAL_VARIABLES.has(name) && !Str.startsWith("_")(name);

/**
 * Chooses which unused variables to report in a script, none when allexport makes every assignment
 * an export.
 */
export const unusedReported = (root: SyntaxNode): ((name: string) => boolean) => {
  if (hasAllexport(root)) {
    return () => false;
  }
  return isReportedUnused;
};
