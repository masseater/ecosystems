import { Array as Arr, Option, Order, Record as Rec, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";

import { CODES } from "./codes.ts";
import type { CodeName } from "./codes.ts";

/**
 * Column stride of a tab stop, so reported columns match how ShellCheck counts tabs.
 * @hime5 fu4.shell-finding.tab-width
 */
const TAB_WIDTH = 8;

/**
 * Offset that turns zero-based counts into the one-based columns a report shows.
 * @hime5 fu4.shell-finding.one-based
 */
const FIRST = 1;

/**
 * Starting column of a line and the fallback rank of an unknown code.
 * @hime5 fu4.shell-finding.zero
 */
const NONE = 0;

/** One shell diagnostic located at a line and column, with the variable or word it is about. */
export interface Finding {
  readonly code: CodeName;
  readonly line: number;
  readonly column: number;
  readonly subject: string;
}

/**
 * Mutable context a shell script check runs in: the source text, the reads proven safe, and
 * callbacks that collect findings and track variable assignments and uses.
 */
export interface State {
  readonly source: string;
  readonly cleanReads: ReadonlySet<number>;
  readonly add: (finding: Finding) => void;
  readonly assign: (finding: Finding) => void;
  readonly use: (name: string) => void;
}

/** Moves a column past one character, jumping to the next tab stop on a tab. */
const advance = (column: number, char: string): number => {
  if (char === "\t") {
    return column + TAB_WIDTH - (column % TAB_WIDTH);
  }
  return column + FIRST;
};

/** Measures the visual width of a line prefix with tab stops expanded. */
const widthOf = (text: string): number => {
  let column = NONE;
  for (const char of text) {
    column = advance(column, char);
  }
  return column;
};

/** Check context plus the diagnostic code to raise at a syntax node. */
export interface At {
  readonly state: State;
  readonly code: CodeName;
}

/**
 * Builds a diagnostic for a syntax node by computing its line and tab-aware column from the source.
 */
export const findingAt =
  ({ state, code }: At) =>
  (node: SyntaxNode, subject: string): Finding => {
    const lines = Str.split("\n")(Str.slice(NONE, node.start)(state.source));
    const last = Option.getOrElse(Arr.last(lines), () => "");
    return { code, line: lines.length, column: widthOf(last) + FIRST, subject };
  };

/** Records a diagnostic without a subject at a syntax node. */
export const report =
  (at: At) =>
  (node: SyntaxNode): void => {
    at.state.add(findingAt(at)(node, ""));
  };

/** Renders the text of a diagnostic, prefixing its subject when it names one. */
export const messageOf = (finding: Finding): string => {
  const { message } = CODES[finding.code];
  if (Str.isEmpty(finding.subject)) {
    return message;
  }
  return `${finding.subject} ${message}`;
};

/**
 * Declaration order of diagnostic codes, used to break ties between findings at one position.
 * @hime5 fu4.shell-finding.code-order
 */
const ORDER = Rec.keys(CODES);

/** Position of a diagnostic's code in the declaration order. */
const rankOf = (finding: Finding): number =>
  pipe(
    ORDER,
    Arr.findFirstIndex((code) => code === finding.code),
    Option.getOrElse(() => NONE),
  );

/** Orders diagnostics by line. */
const byLine = Order.mapInput(Order.Number, (finding: Finding) => finding.line);

/** Orders diagnostics by column. */
const byColumn = Order.mapInput(Order.Number, (finding: Finding) => finding.column);

/** Orders diagnostics by where their code is declared. */
const byCode = Order.mapInput(Order.Number, rankOf);

/** Orders diagnostics by line, then column, then code, matching ShellCheck output order. */
const byPosition = pipe(byLine, Order.combine(byColumn), Order.combine(byCode));

/** Puts diagnostics in the stable order the report prints them in. */
export const sortedFindings = (findings: readonly Finding[]): readonly Finding[] =>
  Arr.sort(findings, byPosition);
