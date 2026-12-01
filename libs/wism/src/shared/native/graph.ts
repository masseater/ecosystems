import { STRING_WORDS, WORD, spanText, wordAt } from "@masseater.dev/lint-host";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { GraphEdge, GraphUse, ImportTarget } from "#/shared/config/index.ts";

const HEADER_WORDS = 5;
const EDGE_WORDS = 7;
const USE_WORDS = 7;
const UTF8 = "utf8";
const BYTE = 1;
const HEADER = { edges: 0, strings: 1, blob: 2, notUtf8: 3, uses: 4 } as const;
const FIELD = {
  from: 0,
  kind: 1,
  target: 2,
  specifier: 3,
  line: 4,
  column: 5,
  wildcard: 6,
} as const;
const USE_FIELD = {
  from: 0,
  target: 1,
  name: 2,
  declaration: 3,
  line: 4,
  column: 5,
  typeOnly: 6,
} as const;
const MODULE = 1;
const SET = 1;
const MODULE_SEPARATOR = "::";

const spansStart = (words: Uint32Array): number =>
  HEADER_WORDS + wordAt(words)(HEADER.edges) * EDGE_WORDS + wordAt(words)(HEADER.uses) * USE_WORDS;

const stringsOf = (words: Uint32Array): ((index: number) => string) => {
  const spans = spansStart(words);
  const blob = new Uint8Array(
    words.buffer,
    words.byteOffset + (spans + wordAt(words)(HEADER.strings) * STRING_WORDS) * WORD,
  );
  return spanText(words)(blob, UTF8)(spans, BYTE);
};

const targetOf = (kind: number, value: string): ImportTarget => {
  if (kind === MODULE) {
    return { type: "module", value: Str.split(value, MODULE_SEPARATOR) };
  }
  return { type: "file", value };
};

export const decodeGraph =
  (files: readonly string[]) =>
  (words: Uint32Array): readonly GraphEdge[] => {
    const text = stringsOf(words);
    const field = (base: number, name: keyof typeof FIELD): number =>
      wordAt(words)(base + FIELD[name]);
    const count = wordAt(words)(HEADER.edges);
    return pipe(
      Arr.makeBy(count, (index) => HEADER_WORDS + index * EDGE_WORDS),
      Arr.take(count),
      Arr.map((base): GraphEdge => ({
        from: Option.getOrElse(Arr.get(files, field(base, "from")), () => ""),
        specifier: text(field(base, "specifier")),
        target: targetOf(field(base, "kind"), text(field(base, "target"))),
        line: field(base, "line"),
        column: field(base, "column"),
        wildcard: field(base, "wildcard") === SET,
      })),
    );
  };

export const decodeUses =
  (files: readonly string[]) =>
  (words: Uint32Array): readonly GraphUse[] => {
    const text = stringsOf(words);
    const start = HEADER_WORDS + wordAt(words)(HEADER.edges) * EDGE_WORDS;
    const field = (base: number, name: keyof typeof USE_FIELD): number =>
      wordAt(words)(base + USE_FIELD[name]);
    const count = wordAt(words)(HEADER.uses);
    return pipe(
      Arr.makeBy(count, (index) => start + index * USE_WORDS),
      Arr.map((base): GraphUse => ({
        from: Option.getOrElse(Arr.get(files, field(base, "from")), () => ""),
        declaration: text(field(base, "declaration")),
        target: text(field(base, "target")),
        name: text(field(base, "name")),
        typeOnly: field(base, "typeOnly") === SET,
        line: field(base, "line"),
        column: field(base, "column"),
      })),
    );
  };

export const decodeNotUtf8 =
  (files: readonly string[]) =>
  (words: Uint32Array): readonly string[] => {
    const start =
      spansStart(words) +
      wordAt(words)(HEADER.strings) * STRING_WORDS +
      Math.ceil(wordAt(words)(HEADER.blob) / WORD);
    const count = wordAt(words)(HEADER.notUtf8);
    return pipe(
      Arr.makeBy(count, (index) => wordAt(words)(start + index)),
      Arr.take(count),
      Arr.flatMap((position) => Option.toArray(Arr.get(files, position))),
    );
  };
