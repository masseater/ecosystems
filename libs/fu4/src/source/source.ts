import { Array as Arr, Option, String as Str, pipe } from "effect";

import { YAML_KINDS, YAML_STYLES } from "#/config/index.ts";
import type { ParseError, Position, Source, SyntaxNode, YamlNode } from "#/config/index.ts";
import { CONCRETE, FLAG, NONE, SEMANTIC } from "#/native/index.ts";
import type { SourceView } from "#/native/index.ts";

/** @hime5 fu4.source.first Offset that turns a zero-based index into a one-based line or column and steps past a matched newline. */
const FIRST = 1;

/** @hime5 fu4.source.first-line Index of the first line, where the list of line start offsets begins. */
const FIRST_LINE = 0;

/** @hime5 fu4.source.half Divisor that picks the midpoint during the binary search for the line containing an offset. */
const HALF = 2;

/** @hime5 fu4.source.bit Base used to isolate one bit of the native node flags word. */
const BIT = 2;

/** @hime5 fu4.source.set Remainder that marks a flag bit as on when testing the native node flags. */
const SET = 1;

/** @hime5 fu4.source.error-field Slots of a parse error record in the native source view: line, column and message. */
const ERROR_FIELD = { line: 0, column: 1, message: 2 } as const;

/** @hime5 fu4.source.line-break Matches any of the CRLF, CR and LF line endings when splitting the source into lines. */
const LINE_BREAK = /\r\n|\r|\n/u;

/** @hime5 fu4.source.newlines Finds every LF so the offsets where lines start can be computed. */
const NEWLINES = /\n/gu;

const pick = <Value>(values: readonly Value[], index: number, fallback: Value): Value =>
  pipe(
    Arr.get(values, index),
    Option.getOrElse(() => fallback),
  );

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

const memo = <Node>(make: (id: number) => Node): ((id: number) => Node) => {
  const made = new Map<number, Node>();
  return (id) => made.getOrInsertComputed(id, () => make(id));
};

const times = <Value>(count: number, make: (index: number) => Value): readonly Value[] =>
  Array.from({ length: count }, (_empty, index) => make(index));

const childrenOf =
  <Node>(view: SourceView, at: (id: number) => Node) =>
  (start: number, count: number): readonly Node[] =>
    times(count, (offset) => at(view.child(start + offset)));

const yamlTree = (view: SourceView): ((id: number) => YamlNode) => {
  const at: (id: number) => YamlNode = memo((id) => {
    const field = (name: keyof typeof SEMANTIC): number => view.semantic(id, SEMANTIC[name]);
    const children = lazy(() => childrenOf(view, at)(field("childStart"), field("childCount")));
    return {
      id,
      kind: pick(YAML_KINDS, field("kind"), "scalar"),
      tag: view.stringAt(field("tag")),
      value: view.stringAt(field("value")),
      style: pick(YAML_STYLES, field("style"), "plain"),
      line: field("line"),
      column: field("column"),
      get children(): readonly YamlNode[] {
        return children();
      },
    };
  });
  return at;
};

const hasFlag = (flags: number, flag: number): boolean => Math.floor(flags / flag) % BIT === SET;

const present = (index: number): Option.Option<number> =>
  Option.liftPredicate(index, (value) => value !== NONE);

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

const syntaxTree = (view: SourceView): ((id: number) => SyntaxNode) => {
  const at: (id: number) => SyntaxNode = memo((id) => syntaxNode(view, at)(id));
  return at;
};

export const lineStartsOf = (text: string): readonly number[] => [
  FIRST_LINE,
  ...Array.from(Str.matchAll(NEWLINES)(text), (match) => (match.index ?? FIRST_LINE) + FIRST),
];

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

const positionIn = (text: string): ((offset: number) => Position) => {
  const starts = lineStartsOf(text);
  return (offset) => {
    const line = lineAt(starts, offset);
    return { line: line + FIRST, column: offset - (starts[line] ?? FIRST_LINE) + FIRST };
  };
};

const errorsOf = (view: SourceView): readonly ParseError[] =>
  times(view.errorCount, (index) => ({
    line: view.error(index, ERROR_FIELD.line),
    column: view.error(index, ERROR_FIELD.column),
    message: view.stringAt(view.error(index, ERROR_FIELD.message)),
  }));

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
