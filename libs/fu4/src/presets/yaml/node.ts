import { Array as Arr, Option, Result, pipe } from "effect";

import type { Position, Source, YamlNode } from "#/config/index.ts";

/**
 * Number of children each key and value entry takes in a mapping's flat child list.
 * @hime5 fu4.yaml-node.entry-width
 */
const PAIR = 2;

/**
 * Offset of the key inside one mapping entry.
 * @hime5 fu4.yaml-node.key-offset
 */
const KEY = 0;

/**
 * Offset of the value inside one mapping entry.
 * @hime5 fu4.yaml-node.value-offset
 */
const VALUE = 1;

/** One entry of a YAML mapping, its key node and value node together. */
export interface Pair {
  readonly key: YamlNode;
  readonly value: YamlNode;
}

/** A scalar's text together with where it sits and whether it was written in quotes. */
export interface Text extends Position {
  readonly value: string;
  readonly quoted: boolean;
}

/**
 * Tells whether a scalar was written in single or double quotes, which keeps it from being read as
 * a bool or null.
 */
export const isQuoted = (node: YamlNode): boolean =>
  node.style === "single-quoted" || node.style === "double-quoted";

/** Tells whether a node is an explicit or empty null scalar. */
export const isNull = (node: YamlNode): boolean => node.kind === "scalar" && node.tag === "!!null";

/** Lists the key and value entries of a mapping, or none for any other node. */
export const pairsOf = (node: YamlNode): readonly Pair[] => {
  if (node.kind !== "mapping") {
    return [];
  }
  return pipe(
    Arr.chunksOf(node.children, PAIR),
    Arr.flatMap((chunk) =>
      pipe(
        Option.all([Arr.get(chunk, KEY), Arr.get(chunk, VALUE)]),
        Option.map(([key, value]): Pair => ({ key, value })),
        Option.toArray,
      ),
    ),
  );
};

/** Lists the key texts of a mapping in written order. */
export const keysOf = (node: YamlNode): readonly string[] =>
  pipe(
    pairsOf(node),
    Arr.map((pair) => pair.key.value),
  );

/** Finds the value under a key of a mapping. */
export const valueAt =
  (key: string) =>
  (node: YamlNode): Option.Option<YamlNode> =>
    pipe(
      pairsOf(node),
      Arr.findFirst((pair) => pair.key.value === key),
      Option.map((pair) => pair.value),
    );

/** Captures a scalar's text along with its position and quoting. */
export const textOf = (node: YamlNode): Text => ({
  value: node.value,
  quoted: isQuoted(node),
  line: node.line,
  column: node.column,
});

/** Formats a position as line and column, as actionlint prints it in messages. */
export const describePosition = (position: Position): string =>
  `line:${String(position.line)},col:${String(position.column)}`;

/**
 * Runs a reader over parsed YAML only when parsing succeeded, otherwise failing with the first
 * syntax error.
 */
export const readYaml =
  <Value>(read: (source: Source) => Result.Result<Value, string>) =>
  (source: Source): Result.Result<Value, string> =>
    pipe(
      Arr.head(source.errors),
      Option.match({
        onNone: () => read(source),
        onSome: (error) => Result.fail(`yaml: line ${String(error.line)}: ${error.message}`),
      }),
    );
