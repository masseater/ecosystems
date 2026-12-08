import { Array as Arr, Option, Result, pipe } from "effect";

import type { Position, Source, YamlNode } from "#/config/index.ts";

/** @hime5 fu4.yaml-node.entry-width Number of children each key and value entry takes in a mapping's flat child list. */
const PAIR = 2;

/** @hime5 fu4.yaml-node.key-offset Offset of the key inside one mapping entry. */
const KEY = 0;

/** @hime5 fu4.yaml-node.value-offset Offset of the value inside one mapping entry. */
const VALUE = 1;

export interface Pair {
  readonly key: YamlNode;
  readonly value: YamlNode;
}

export interface Text extends Position {
  readonly value: string;
  readonly quoted: boolean;
}

export const isQuoted = (node: YamlNode): boolean =>
  node.style === "single-quoted" || node.style === "double-quoted";

export const isNull = (node: YamlNode): boolean => node.kind === "scalar" && node.tag === "!!null";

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

export const keysOf = (node: YamlNode): readonly string[] =>
  pipe(
    pairsOf(node),
    Arr.map((pair) => pair.key.value),
  );

export const valueAt =
  (key: string) =>
  (node: YamlNode): Option.Option<YamlNode> =>
    pipe(
      pairsOf(node),
      Arr.findFirst((pair) => pair.key.value === key),
      Option.map((pair) => pair.value),
    );

export const textOf = (node: YamlNode): Text => ({
  value: node.value,
  quoted: isQuoted(node),
  line: node.line,
  column: node.column,
});

export const describePosition = (position: Position): string =>
  `line:${String(position.line)},col:${String(position.column)}`;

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
