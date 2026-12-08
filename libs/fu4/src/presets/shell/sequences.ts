import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { fieldOf, fieldsOf } from "#/presets/syntax/index.ts";

import { report } from "./finding.ts";
import type { State } from "./finding.ts";

/**
 * Fewest consecutive appends to one file that SC2129 suggests grouping.
 * @hime5 fu4.shell-sequences.minimum-appends
 */
const MINIMUM_APPENDS = 3;

/**
 * Step to the next statement and the single statement count of a substitution.
 * @hime5 fu4.shell-sequences.next
 */
const NEXT = 1;

/**
 * elif and else clauses, which hold their own statement lists.
 * @hime5 fu4.shell-sequences.clauses
 */
const CLAUSES = new Set(["elif_clause", "else_clause"]);

/**
 * Node types whose children form one run of statements.
 * @hime5 fu4.shell-sequences.blocks
 */
const BLOCKS = new Set([
  "program",
  "compound_statement",
  "subshell",
  "do_group",
  "command_substitution",
  "else_clause",
]);

/**
 * Commands that may read ls output in a pipeline without SC2012.
 * @hime5 fu4.shell-sequences.ls-sinks
 */
const LS_SINKS = new Set(["grep", "xargs"]);

/** Named statements among child nodes, skipping comments and clauses. */
const statementsOf = (nodes: readonly SyntaxNode[]): readonly SyntaxNode[] =>
  pipe(
    nodes,
    Arr.filter((node) => node.named && node.type !== "comment" && !CLAUSES.has(node.type)),
  );

/** Splits an if or elif node into its condition and body statements. */
const splitAtThen = (node: SyntaxNode): readonly (readonly SyntaxNode[])[] => {
  const index = Arr.findFirstIndex(node.children, (child) => !child.named && child.type === "then");
  return Option.match(index, {
    onNone: () => [statementsOf(node.children)],
    onSome: (found) => [
      statementsOf(Arr.take(node.children, found)),
      statementsOf(Arr.drop(node.children, found + NEXT)),
    ],
  });
};

/** Runs of consecutive statements inside a node. */
const sequencesOf = (node: SyntaxNode): readonly (readonly SyntaxNode[])[] => {
  if (BLOCKS.has(node.type)) {
    return [statementsOf(node.children)];
  }
  if (node.type === "if_statement" || node.type === "elif_clause") {
    return splitAtThen(node);
  }
  if (node.type === "while_statement") {
    return [fieldsOf("condition")(node)];
  }
  return [];
};

/** Tells whether a redirect appends to a file. */
const isAppend = (redirect: SyntaxNode): boolean =>
  redirect.type === "file_redirect" &&
  pipe(
    redirect.children,
    Arr.some((child) => !child.named && child.type === ">>"),
  );

/** File a statement appends to and the statement doing it. */
interface Target {
  readonly file: string;
  readonly at: SyntaxNode;
}

/** File a statement or the last stage of its pipeline appends to. */
const targetOf = (node: SyntaxNode): Option.Option<Target> => {
  if (node.type === "pipeline") {
    return pipe(Arr.last(statementsOf(node.children)), Option.flatMap(targetOf));
  }
  if (node.type !== "redirected_statement") {
    return Option.none();
  }
  return pipe(
    fieldsOf("redirect")(node),
    Arr.findFirst(isAppend),
    Option.flatMap(fieldOf("destination")),
    Option.map((file) => ({ file: file.text, at: node })),
  );
};

/** Tells whether two statements append to the same file. */
const sameFile = (left: Option.Option<Target>, right: Option.Option<Target>): boolean =>
  Option.isSome(left) && Option.isSome(right) && left.value.file === right.value.file;

/** First statement of every run of enough consecutive appends to one file. */
const appendGroups = (statements: readonly SyntaxNode[]): readonly SyntaxNode[] => {
  const targets = pipe(statements, Arr.map(targetOf));
  if (!Arr.isReadonlyArrayNonEmpty(targets)) {
    return [];
  }
  return pipe(
    targets,
    Arr.groupWith(sameFile),
    Arr.filter((group) => group.length >= MINIMUM_APPENDS),
    Arr.flatMap((group) => Option.toArray(Arr.headNonEmpty(group))),
    Arr.map((target) => target.at),
  );
};

/** Reports repeated appends to one file, as SC2129 does. */
export const checkSequence =
  (state: State) =>
  (node: SyntaxNode): void => {
    for (const statements of sequencesOf(node)) {
      for (const at of appendGroups(statements)) {
        report({ state, code: "multipleAppends" })(at);
      }
    }
  };

/** Tells whether a statement is the only one in a command substitution. */
const isInExpansion = (node: SyntaxNode): boolean =>
  Option.exists(
    Option.fromNullishOr(node.parent),
    (parent) =>
      parent.type === "command_substitution" && statementsOf(parent.children).length === NEXT,
  );

/** Reports a redirect with no command, as SC2188 does. */
export const checkRedirect =
  (state: State) =>
  (node: SyntaxNode): void => {
    const dangling =
      Option.isNone(fieldOf("body")(node)) &&
      !Option.exists(Option.fromNullishOr(node.parent), (parent) => parent.type === "pipeline") &&
      !isInExpansion(node);
    if (!dangling) {
      return;
    }
    for (const redirect of Option.toArray(Arr.head(fieldsOf("redirect")(node)))) {
      report({ state, code: "redirectedNowhere" })(redirect);
    }
  };

/** Simple command a statement runs, through redirects. */
const commandOf = (node: SyntaxNode): Option.Option<SyntaxNode> => {
  if (node.type === "command") {
    return Option.some(node);
  }
  if (node.type === "redirected_statement") {
    return pipe(fieldOf("body")(node), Option.flatMap(commandOf));
  }
  return Option.none();
};

/** Name of the command a statement runs. */
const firstWordOf = (node: SyntaxNode): string =>
  pipe(
    commandOf(node),
    Option.flatMap(fieldOf("name")),
    Option.map((name) => name.text),
    Option.getOrElse(() => ""),
  );

/** Tells whether ls is given a flag that keeps its output safe to parse. */
const hasNoSort = (node: SyntaxNode): boolean =>
  pipe(
    commandOf(node),
    Option.map(fieldsOf("argument")),
    Option.exists(Arr.some((arg) => Str.startsWith("-")(arg.text) && Str.includes("N")(arg.text))),
  );

/** Reports ls piped into another command, as SC2012 does. */
export const checkPipeline =
  (state: State) =>
  (node: SyntaxNode): void => {
    const elements = statementsOf(node.children);
    const words = pipe(elements, Arr.map(firstWordOf));
    const pairs = Arr.zip(words, Arr.drop(words, NEXT));
    const piped = pipe(
      pairs,
      Arr.some(([left, right]) => left === "ls" && LS_SINKS.has(right)),
    );
    if (piped) {
      return;
    }
    const listed = pipe(
      Arr.zip(elements, Arr.drop(words, NEXT)),
      Arr.filter(([element]) => firstWordOf(element) === "ls" && !hasNoSort(element)),
    );
    for (const [element] of listed) {
      report({ state, code: "lsInPipeline" })(element);
    }
  };
