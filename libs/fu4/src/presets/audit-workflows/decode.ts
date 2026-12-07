import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import type { YamlNode } from "#/config/index.ts";
import { isNull, pairsOf } from "#/presets/yaml/index.ts";

/** Reads a typed value out of a parsed YAML node, failing with a message that names the line. */
export type Decoder<Value> = (node: YamlNode) => Result.Result<Value, string>;

/** A YAML mapping with its keys indexed, ready for reading named fields. */
export interface Fields {
  readonly node: YamlNode;
  readonly entries: ReadonlyMap<string, YamlNode>;
}

/**
 * YAML tags of scalars that hold numbers.
 * @hime5 fu4.decode.numeric-tags
 */
const NUMERIC = new Set(["!!int", "!!float"]);

/** Tells whether a YAML node is a scalar tagged as text. */
export const isString = (node: YamlNode): boolean => node.kind === "scalar" && node.tag === "!!str";

/** Message for a node whose YAML type differs from what a field expects, with its line. */
const mismatch = (node: YamlNode, expected: string): string =>
  `invalid type at line ${String(node.line)}: expected ${expected}`;

/** Accepts only a YAML scalar tagged as text. */
export const string: Decoder<string> = (node) =>
  Result.liftPredicate(
    node.value,
    () => isString(node),
    () => mismatch(node, "a string"),
  );

/**
 * Accepts any non-null YAML scalar as its text, for fields that GitHub reads as strings whatever
 * their tag.
 */
export const anyScalar: Decoder<string> = (node) =>
  Result.liftPredicate(
    node.value,
    () => node.kind === "scalar" && !isNull(node),
    () => mismatch(node, "a string"),
  );

/** Accepts a YAML scalar tagged as true or false. */
export const boolean: Decoder<boolean> = (node) =>
  Result.liftPredicate(
    Str.toLowerCase(node.value) === "true",
    () => node.kind === "scalar" && node.tag === "!!bool",
    () => mismatch(node, "a boolean"),
  );

/** Accepts a YAML scalar tagged as an integer or a float. */
export const number: Decoder<number> = (node) =>
  Result.liftPredicate(
    Number(node.value),
    () => node.kind === "scalar" && NUMERIC.has(node.tag),
    () => mismatch(node, "a number"),
  );

/** Accepts only a YAML null, for keys whose presence alone matters. */
export const unit: Decoder<true> = (node) =>
  Result.liftPredicate(
    true as const,
    () => isNull(node),
    () => mismatch(node, "null"),
  );

/** Accepts a text scalar only when it is one of the allowed values. */
export const literal =
  <const Value extends string>(values: readonly Value[]): Decoder<Value> =>
  (node) =>
    Result.flatMap(string(node), (value) =>
      Result.fromOption(
        Arr.findFirst(values, (each) => each === value),
        () => `unknown variant \`${value}\``,
      ),
    );

/** Reads a YAML sequence with the same decoder for every item. */
export const sequence =
  <Value>(item: Decoder<Value>): Decoder<readonly Value[]> =>
  (node) => {
    if (node.kind !== "sequence") {
      return Result.fail(mismatch(node, "a sequence"));
    }
    return Result.all(pipe(node.children, Arr.map(item)));
  };

/** Lists the key and value pairs of a YAML mapping in order. */
export const entriesOf = (
  node: YamlNode,
): Result.Result<readonly (readonly [string, YamlNode])[], string> => {
  if (node.kind !== "mapping") {
    return Result.fail(mismatch(node, "a mapping"));
  }
  return Result.all(
    Arr.map(pairsOf(node), (pair) =>
      Result.map(string(pair.key), (key) => [key, pair.value] as const),
    ),
  );
};

/** Decodes the value of one mapping entry and keeps its key. */
const entryOf =
  <Value>(value: Decoder<Value>) =>
  ([key, each]: readonly [string, YamlNode]): Result.Result<readonly [string, Value], string> =>
    pipe(
      value(each),
      Result.map((decoded) => [key, decoded] as const),
    );

/** Reads a YAML mapping whose values all share one decoder, keyed by name. */
export const record =
  <Value>(value: Decoder<Value>): Decoder<ReadonlyMap<string, Value>> =>
  (node) => {
    const entry = entryOf(value);
    return pipe(
      entriesOf(node),
      Result.flatMap((entries) => Result.all(pipe(entries, Arr.map(entry)))),
      Result.map((decoded) => new Map(decoded)),
    );
  };

/** Indexes a YAML mapping by key, failing when a key appears twice. */
export const fieldsOf = (node: YamlNode): Result.Result<Fields, string> =>
  Result.flatMap(entriesOf(node), (entries) => {
    const keys = pipe(
      entries,
      Arr.map(([key]) => key),
    );
    const duplicate = Arr.findFirst(keys, (key, index) => keys.indexOf(key) !== index);
    if (Option.isSome(duplicate)) {
      return Result.fail(`duplicate field \`${duplicate.value}\``);
    }
    return Result.succeed({ node, entries: new Map(entries) });
  });

/** Looks up the node written under a key of a mapping. */
export const nodeAt =
  (fields: Fields) =>
  (name: string): Option.Option<YamlNode> =>
    Option.fromNullishOr(fields.entries.get(name));

/** Reads a field that must be present, failing when it is missing. */
export const required =
  (name: string) =>
  <Value>(decoder: Decoder<Value>) =>
  (fields: Fields): Result.Result<Value, string> =>
    Option.match(nodeAt(fields)(name), {
      onNone: () => Result.fail(`missing field \`${name}\``),
      onSome: decoder,
    });

/** Reads a field that may be absent or null. */
export const optional =
  (name: string) =>
  <Value>(decoder: Decoder<Value>) =>
  (fields: Fields): Result.Result<Option.Option<Value>, string> =>
    Option.match(
      pipe(
        nodeAt(fields)(name),
        Option.filter((node) => !isNull(node)),
      ),
      {
        onNone: () => Result.succeed(Option.none()),
        onSome: (node) => Result.map(decoder(node), Option.some),
      },
    );

/** Reads a field, using a fallback when it is absent. */
export const defaulted =
  (name: string) =>
  <Value>(decoder: Decoder<Value>) =>
  (fallback: () => NoInfer<Value>) =>
  (fields: Fields): Result.Result<Value, string> =>
    Option.match(nodeAt(fields)(name), {
      onNone: () => Result.succeed(fallback()),
      onSome: decoder,
    });

/** Reads a field, using a fallback when it is absent or null. */
export const nullDefaulted =
  (name: string) =>
  <Value>(decoder: Decoder<Value>) =>
  (fallback: () => NoInfer<Value>) =>
  (fields: Fields): Result.Result<Value, string> =>
    Option.match(
      pipe(
        nodeAt(fields)(name),
        Option.filter((node) => !isNull(node)),
      ),
      {
        onNone: () => Result.succeed(fallback()),
        onSome: decoder,
      },
    );

/**
 * Tries several decoders and keeps the first that succeeds, for fields with more than one allowed
 * shape.
 */
export const untagged =
  <Value>(...decoders: readonly Decoder<Value>[]): Decoder<Value> =>
  (node) =>
    pipe(
      decoders,
      Arr.map((decoder) => decoder(node)),
      Arr.findFirst(Result.isSuccess),
      Option.getOrElse(() =>
        Result.fail(`data did not match any variant at line ${String(node.line)}`),
      ),
    );

/** Accepts either one value or a sequence of them, always giving a list. */
export const scalarOrVector = <Value>(item: Decoder<Value>): Decoder<readonly Value[]> =>
  untagged<readonly Value[]>((node) => Result.map(item(node), Arr.of), sequence(item));

/** Transforms the value a decoder reads. */
export const map =
  <Value>(decoder: Decoder<Value>) =>
  <Output>(transform: (value: Value) => Output): Decoder<Output> =>
  (node) =>
    Result.map(decoder(node), transform);

/** Reads a YAML mapping into a value built from its named fields. */
export const struct =
  <Value>(build: (fields: Fields) => Result.Result<Value, string>): Decoder<Value> =>
  (node) =>
    Result.flatMap(fieldsOf(node), build);
