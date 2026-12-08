import { sortedRecord } from "@r_masseater/lint-host/collections";
import { Array as Arr, Option, pipe } from "effect";

import type { YamlNode } from "#/config/index.ts";
import type { RawValue } from "#/presets/workflow/job-types.ts";

import { parseMapping } from "./mapping.ts";
import type { Entry } from "./mapping.ts";
import type { Sink } from "./sink.ts";

/**
 * Collects the mapping entries a parser accepts into a record keyed by entry id and sorted by key.
 */
export const rawEntries =
  <Value>(parse: (entry: Entry) => Option.Option<Value>) =>
  (entries: readonly Entry[]): Readonly<Record<string, Value>> =>
    sortedRecord(
      pipe(
        entries,
        Arr.flatMap((entry) =>
          pipe(
            parse(entry),
            Option.map((value): readonly [string, Value] => [entry.id, value]),
            Option.toArray,
          ),
        ),
      ),
    );

/**
 * A parser that reads a YAML node into an untyped matrix value, or nothing when the node cannot be
 * read.
 */
type Parse = (node: YamlNode) => Option.Option<RawValue>;

/** Reads a YAML sequence in a matrix row into an array value of the elements that parse. */
const rawArray = (node: YamlNode, parse: Parse): RawValue => ({
  line: node.line,
  column: node.column,
  type: "array",
  elems: pipe(
    node.children,
    Arr.flatMap((child) => Option.toArray(parse(child))),
  ),
});

/**
 * Reads a YAML mapping in a matrix row into an object value, with keys compared case-insensitively
 * and an empty mapping allowed.
 */
const rawObject = (sink: Sink, node: YamlNode, parse: Parse): RawValue => {
  const entries = parseMapping(sink)({
    place: "matrix row value",
    node,
    allowEmpty: true,
    caseSensitive: false,
  });
  return {
    line: node.line,
    column: node.column,
    type: "object",
    props: rawEntries((entry) => parse(entry.value))(entries),
  };
};

/**
 * Reads a matrix row value of any shape into an untyped value that keeps its position, reporting
 * nodes of an unexpected kind.
 */
export const parseRawValue =
  (sink: Sink) =>
  (node: YamlNode): Option.Option<RawValue> => {
    if (node.kind === "scalar") {
      return Option.some({
        line: node.line,
        column: node.column,
        type: "string",
        value: node.value,
      });
    }
    if (node.kind === "sequence") {
      return Option.some(rawArray(node, parseRawValue(sink)));
    }
    if (node.kind === "mapping") {
      return Option.some(rawObject(sink, node, parseRawValue(sink)));
    }
    sink.error(node, `unexpected ${node.kind} node on parsing value in matrix row`);
    return Option.none();
  };
