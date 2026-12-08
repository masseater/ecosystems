import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";

import { ancestors } from "./node.ts";

/**
 * Kind of place a shell expansion appears in, deciding whether word splitting and globbing apply to
 * it.
 */
export type Context = "arithmetic" | "array" | "quiet" | "word";

/**
 * Kind of place each enclosing node type sets for an expansion inside it, such as quiet in strings
 * and assignments and word in commands.
 * @hime5 fu4.shell-context.node-contexts
 */
const CONTEXTS: Readonly<Record<string, Context>> = {
  string: "quiet",
  heredoc_body: "quiet",
  variable_assignments: "quiet",
  declaration_command: "quiet",
  case_statement: "quiet",
  for_statement: "quiet",
  subscript: "quiet",
  expansion: "quiet",
  variable_assignment: "quiet",
  arithmetic_expansion: "arithmetic",
  array: "array",
  command: "word",
  file_redirect: "word",
  herestring_redirect: "word",
};

/** A double-bracket test does not split words while a single-bracket test does. */
const testContext = (node: SyntaxNode): Context => {
  if (Str.startsWith("[[")(node.text)) {
    return "quiet";
  }
  return "word";
};

/** Kind of place an enclosing node sets, if that node decides it. */
const contextAt = (node: SyntaxNode): Option.Option<Context> => {
  if (node.type === "test_command") {
    return Option.some(testContext(node));
  }
  return Rec.get(CONTEXTS, node.type);
};

/**
 * Kind of place an expansion sits in, taken from its nearest deciding ancestor and quiet when none
 * decides.
 */
export const contextOf = (node: SyntaxNode): Context =>
  pipe(
    ancestors(node),
    Arr.findFirst(contextAt),
    Option.getOrElse((): Context => "quiet"),
  );
