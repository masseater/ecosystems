import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Source, SyntaxNode } from "#/config/index.ts";

import { checkCommand } from "./commands.ts";
import { sortedFindings } from "./finding.ts";
import type { Finding, State } from "./finding.ts";
import { cleanReads } from "./flow/index.ts";
import { hasError } from "./node.ts";
import { checkSingleQuoted } from "./quotes.ts";
import { checkPipeline, checkRedirect, checkSequence } from "./sequences.ts";
import {
  checkAssignment,
  checkCommandWrites,
  checkDeclaration,
  checkLoopVariable,
  checkMaskedReturns,
  checkName,
  checkTestUse,
  unusedReported,
} from "./variables.ts";
import { checkExpansion, checkSubstitution } from "./words.ts";

export { CODES } from "./codes.ts";

/**
 * Matches a dollar sign followed by a backslash, which the shell grammar cannot parse.
 * @hime5 fu4.shell.literal-dollar
 */
const LITERAL_DOLLAR = /\$(?=\\)/gu;

/**
 * Replaces dollar signs the shell grammar cannot parse so the rest of the script can still be
 * checked.
 */
export const parseableScript = (script: string): string =>
  Str.replaceAll(LITERAL_DOLLAR, "_")(script);
export type { Finding } from "./finding.ts";
export { messageOf } from "./finding.ts";

/** A check run on every syntax node of one type, reporting through the shared state. */
type Check = (state: State) => (node: SyntaxNode) => void;

/**
 * Shellcheck-style checks to run for each kind of shell syntax node.
 * @hime5 fu4.shell.checks
 */
const CHECKS: Readonly<Record<string, Check>> = {
  simple_expansion: checkExpansion,
  expansion: checkExpansion,
  command_substitution: checkSubstitution,
  command: (state) => (node) => {
    checkCommand(state)(node);
    checkCommandWrites(state)(node);
  },
  for_statement: checkLoopVariable,
  unary_expression: checkTestUse,
  declaration_command: (state) => (node) => {
    checkDeclaration(state)(node);
    checkMaskedReturns(state)(node);
  },
  raw_string: checkSingleQuoted,
  pipeline: checkPipeline,
  redirected_statement: checkRedirect,
  variable_assignment: checkAssignment,
  variable_name: checkName,
};

/** Walks the syntax tree of a script and runs the checks for each node. */
const visit =
  (state: State) =>
  (node: SyntaxNode): void => {
    checkSequence(state)(node);
    for (const check of Option.toArray(Rec.get(CHECKS, node.type))) {
      check(state)(node);
    }
    for (const child of node.namedChildren) {
      visit(state)(child);
    }
  };

/**
 * Collects every finding in a parsed script, including variables assigned and never used, sorted by
 * position.
 */
const findingsIn = (source: string, root: SyntaxNode): readonly Finding[] => {
  const findings: Finding[] = [];
  const assigned = new Map<string, Finding>();
  const used = new Set<string>();
  const state: State = {
    source,
    cleanReads: cleanReads(root),
    add: (finding) => {
      findings.push(finding);
    },
    assign: (finding) => {
      assigned.set(finding.subject, finding);
    },
    use: (name) => {
      used.add(name);
    },
  };
  visit(state)(root);
  const reported = unusedReported(root);
  const unused = pipe(
    Arr.fromIterable(assigned.values()),
    Arr.filter((finding) => !used.has(finding.subject) && reported(finding.subject)),
  );
  return sortedFindings([...findings, ...unused]);
};

/**
 * Finds shellcheck-style problems in a shell script, giving none when the script does not parse.
 */
export const checkShell = (parsed: Source): readonly Finding[] =>
  pipe(
    Option.fromNullishOr(parsed.syntax),
    Option.filter((root) => !hasError(root)),
    Option.map((root) => findingsIn(parsed.text, root)),
    Option.getOrElse((): readonly Finding[] => []),
  );
