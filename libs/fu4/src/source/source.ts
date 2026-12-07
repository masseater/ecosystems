import { Array as Arr, Option, String as Str, pipe } from "effect";

import type {
  ParseError,
  Position,
  Source,
  SyntaxNode,
  YamlKind,
  YamlNode,
  YamlStyle,
} from "#/config/index.ts";
import { CONCRETE, FLAG, NONE, SEMANTIC } from "#/native/index.ts";
import type { SourceView } from "#/native/index.ts";

/**
 * Offset that turns a zero-based index into a one-based line or column and steps past a matched
 * newline.
 * @hime5 fu4.source.first
 */
const FIRST = 1;

/**
 * Index of the first line, where the list of line start offsets begins.
 * @hime5 fu4.source.first-line
 */
const FIRST_LINE = 0;

/**
 * Divisor that picks the midpoint during the binary search for the line containing an offset.
 * @hime5 fu4.source.half
 */
const HALF = 2;

/**
 * Base used to isolate one bit of the native node flags word.
 * @hime5 fu4.source.bit
 */
const BIT = 2;

/**
 * Remainder that marks a flag bit as on when testing the native node flags.
 * @hime5 fu4.source.set
 */
const SET = 1;

/**
 * Slots of a parse error record in the native source view: line, column and message.
 * @hime5 fu4.source.error-field
 */
const ERROR_FIELD = { line: 0, column: 1, message: 2 } as const;

/**
 * Matches any of the CRLF, CR and LF line endings when splitting the source into lines.
 * @hime5 fu4.source.line-break
 */
const LINE_BREAK = /\r\n|\r|\n/u;

/**
 * Finds every LF so the offsets where lines start can be computed.
 * @hime5 fu4.source.newlines
 */
const NEWLINES = /\n/gu;

/**
 * YAML node kinds in the order the native parser numbers them.
 * @hime5 fu4.source.yaml-kinds
 */
const KINDS: readonly YamlKind[] = ["scalar", "sequence", "mapping", "alias"];

/**
 * YAML scalar styles in the order the native parser numbers them.
 * @hime5 fu4.source.yaml-styles
 */
const STYLES: readonly YamlStyle[] = [
  "plain",
  "single-quoted",
  "double-quoted",
  "literal",
  "folded",
];

/**
 * Looks up an entry by the index the native parser reported, falling back when the index is out of
 * range.
 */
const pick = <Value>(values: readonly Value[], index: number, fallback: Value): Value =>
  pipe(
    Arr.get(values, index),
    Option.getOrElse(() => fallback),
  );

/**
 * Defers a computation until first use and keeps its result, so unused parts of a parsed file cost
 * nothing.
 */
const lazy = <Value>(make: () => Value): (() => Value) => {
  let made: Option.Option<Value> = Option.none();
  return () =>
    pipe(
      made,
      Option.getOrElse(() => {
        const value = make();
        made = Option.some(value);
        return value;
      }),
    );
};

/**
 * Caches nodes by their native id so each node object is built once and identity is stable across
 * lookups.
 */
const memo = <Node>(make: (id: number) => Node): ((id: number) => Node) => {
  const made = new Map<number, Node>();
  return (id) => made.getOrInsertComputed(id, () => make(id));
};

/** Builds a list of the given length from a function of each index. */
const times = <Value>(count: number, make: (index: number) => Value): readonly Value[] =>
  Array.from({ length: count }, (_empty, index) => make(index));

/** Reads a contiguous run of child ids from the native view and turns each into a node. */
const childrenOf =
  <Node>(view: SourceView, at: (id: number) => Node) =>
  (start: number, count: number): readonly Node[] =>
    times(count, (offset) => at(view.child(start + offset)));

/** Builds YAML nodes on demand from the semantic tables of the native source view. */
const yamlTree = (view: SourceView): ((id: number) => YamlNode) => {
  const at: (id: number) => YamlNode = memo((id) => {
    const field = (name: keyof typeof SEMANTIC): number => view.semantic(id, SEMANTIC[name]);
    const children = lazy(() => childrenOf(view, at)(field("childStart"), field("childCount")));
    return {
      id,
      kind: pick(KINDS, field("kind"), "scalar"),
      tag: view.stringAt(field("tag")),
      value: view.stringAt(field("value")),
      style: pick(STYLES, field("style"), "plain"),
      line: field("line"),
      column: field("column"),
      get children(): readonly YamlNode[] {
        return children();
      },
    };
  });
  return at;
};

/** Tests whether one bit is on in a native node's flags word. */
const hasFlag = (flags: number, flag: number): boolean => Math.floor(flags / flag) % BIT === SET;

/** Turns the native sentinel for an absent index into an empty option. */
const present = (index: number): Option.Option<number> =>
  Option.liftPredicate(index, (value) => value !== NONE);

/**
 * Builds one concrete syntax node from the native view, with parent, children and text computed
 * lazily.
 */
const syntaxNode =
  (view: SourceView, at: (id: number) => SyntaxNode) =>
  (id: number): SyntaxNode => {
    const field = (name: keyof typeof CONCRETE): number => view.concrete(id, CONCRETE[name]);
    const flags = field("flags");
    const start = field("start");
    const end = field("end");
    const children = lazy(() => childrenOf(view, at)(field("childStart"), field("childCount")));
    return {
      id,
      type: view.stringAt(field("kind")),
      named: hasFlag(flags, FLAG.named),
      isError: hasFlag(flags, FLAG.error),
      isMissing: hasFlag(flags, FLAG.missing),
      isExtra: hasFlag(flags, FLAG.extra),
      start,
      end,
      field: pipe(present(field("field")), Option.map(view.stringAt), Option.getOrUndefined),
      get parent(): SyntaxNode | undefined {
        return pipe(present(field("parent")), Option.map(at), Option.getOrUndefined);
      },
      get children(): readonly SyntaxNode[] {
        return children();
      },
      get namedChildren(): readonly SyntaxNode[] {
        return pipe(
          children(),
          Arr.filter((child) => child.named),
        );
      },
      get text(): string {
        return Str.slice(start, end)(view.text);
      },
    };
  };

/**
 * Gives memoized access to concrete syntax nodes by id, so parent and child links resolve to the
 * same objects.
 */
const syntaxTree = (view: SourceView): ((id: number) => SyntaxNode) => {
  const at: (id: number) => SyntaxNode = memo((id) => syntaxNode(view, at)(id));
  return at;
};

/**
 * Lists the offset at which each line of a text begins, used to turn offsets into line and column
 * positions.
 */
export const lineStartsOf = (text: string): readonly number[] => [
  FIRST_LINE,
  ...Array.from(Str.matchAll(NEWLINES)(text), (match) => (match.index ?? FIRST_LINE) + FIRST),
];

/** Finds by binary search the zero-based line containing an offset. */
const lineAt = (starts: readonly number[], offset: number): number => {
  let low = FIRST_LINE;
  let high = starts.length - FIRST;
  while (low < high) {
    const middle = Math.ceil((low + high) / HALF);
    if ((starts[middle] ?? FIRST_LINE) <= offset) {
      low = middle;
    } else {
      high = middle - FIRST;
    }
  }
  return low;
};

/** Builds a converter from character offsets in a text to one-based line and column positions. */
const positionIn = (text: string): ((offset: number) => Position) => {
  const starts = lineStartsOf(text);
  return (offset) => {
    const line = lineAt(starts, offset);
    return { line: line + FIRST, column: offset - (starts[line] ?? FIRST_LINE) + FIRST };
  };
};

/** Reads the parse errors that the native parser reported for a file. */
const errorsOf = (view: SourceView): readonly ParseError[] =>
  times(view.errorCount, (index) => ({
    line: view.error(index, ERROR_FIELD.line),
    column: view.error(index, ERROR_FIELD.column),
    message: view.stringAt(view.error(index, ERROR_FIELD.message)),
  }));

/**
 * Wraps a native source view as the source a rule reads: text, YAML and syntax trees, errors, lines
 * and position lookup.
 */
export const sourceOf = (view: SourceView): Source => {
  const yaml = yamlTree(view);
  const syntax = syntaxTree(view);
  const lines = lazy(() => Str.split(LINE_BREAK)(view.text));
  return {
    text: view.text,
    yaml: pipe(view.semanticRoot, Option.map(yaml), Option.getOrUndefined),
    syntax: pipe(view.concreteRoot, Option.map(syntax), Option.getOrUndefined),
    errors: errorsOf(view),
    get lines(): readonly string[] {
      return lines();
    },
    positionOf: positionIn(view.text),
  };
};
