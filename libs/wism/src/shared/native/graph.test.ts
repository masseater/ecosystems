import { Array as Arr, pipe } from "effect";
import { expect, test } from "vite-plus/test";

import { decodeGraph, decodeNotUtf8, decodeUses } from "./graph.ts";

const WORD = 4;
const PADDING = 0;

interface Words {
  readonly from: number;
  readonly kind: number;
  readonly target: number;
  readonly specifier: number;
  readonly line: number;
  readonly column: number;
  readonly wildcard: number;
}

const wordsOf = (edge: Words): readonly number[] => [
  edge.from,
  edge.kind,
  edge.target,
  edge.specifier,
  edge.line,
  edge.column,
  edge.wildcard,
];

interface UseWords {
  readonly from: number;
  readonly target: number;
  readonly name: number;
  readonly declaration: number;
  readonly line: number;
  readonly column: number;
  readonly typeOnly: number;
}

const wordsOfUse = (use: UseWords): readonly number[] => [
  use.from,
  use.target,
  use.name,
  use.declaration,
  use.line,
  use.column,
  use.typeOnly,
];

const encode = (
  edges: readonly Words[],
  strings: readonly string[],
  {
    notUtf8 = [],
    uses = [],
  }: Readonly<{
    notUtf8?: readonly number[];
    uses?: readonly UseWords[];
  }> = {},
): Uint32Array => {
  const encoder = new TextEncoder();
  const bytes = pipe(
    strings,
    Arr.map((text) => encoder.encode(text)),
  );
  const spans = pipe(
    bytes,
    Arr.scan(PADDING, (offset, chunk) => offset + chunk.length),
    Arr.zip(bytes),
    Arr.flatMap(([offset, chunk]) => [offset, chunk.length]),
  );
  const blob = Uint8Array.from(
    pipe(
      bytes,
      Arr.flatMap((chunk) => [...chunk]),
    ),
  );
  const padded = new Uint8Array(Math.ceil(blob.length / WORD) * WORD);
  padded.set(blob);
  return Uint32Array.from([
    edges.length,
    strings.length,
    blob.length,
    notUtf8.length,
    uses.length,
    ...pipe(edges, Arr.flatMap(wordsOf)),
    ...pipe(uses, Arr.flatMap(wordsOfUse)),
    ...spans,
    ...new Uint32Array(padded.buffer),
    ...notUtf8,
  ]);
};

test("decodes file and module edges with their positions", () => {
  const words = encode(
    [
      { from: 1, kind: 0, target: 0, specifier: 1, line: 3, column: 15, wildcard: 1 },
      { from: 0, kind: 1, target: 2, specifier: 3, line: 1, column: 5, wildcard: 0 },
    ],
    [
      "src/entities/job/index.ts",
      "../entities/job/index.ts",
      "entities::note",
      "crate::entities::note",
    ],
  );
  expect(decodeGraph(["src/lib.rs", "src/app/index.ts"])(words)).toStrictEqual([
    {
      from: "src/app/index.ts",
      specifier: "../entities/job/index.ts",
      target: { type: "file", value: "src/entities/job/index.ts" },
      line: 3,
      column: 15,
      wildcard: true,
    },
    {
      from: "src/lib.rs",
      specifier: "crate::entities::note",
      target: { type: "module", value: ["entities", "note"] },
      line: 1,
      column: 5,
      wildcard: false,
    },
  ]);
});

test("decodes non-ASCII paths", () => {
  const words = encode(
    [{ from: 0, kind: 0, target: 0, specifier: 0, line: 1, column: 1, wildcard: 0 }],
    ["docs/読み.md"],
  );
  expect(
    pipe(
      decodeGraph(["README.md"])(words),
      Arr.map(({ target }) => target),
    ),
  ).toStrictEqual([{ type: "file", value: "docs/読み.md" }]);
});

test("decodes a graph without edges", () => {
  expect(decodeGraph(["a.ts"])(encode([], []))).toStrictEqual([]);
});

const SECOND = 1;
const SINGLE = 1;

test("decodes the files that are not UTF-8 after the strings", () => {
  const words = encode([], ["abcde"], { notUtf8: [SECOND] });
  expect(decodeNotUtf8(["a.ts", "b.ts"])(words)).toStrictEqual(["b.ts"]);
  expect(decodeNotUtf8(["a.ts"])(encode([], ["abcde"]))).toStrictEqual([]);
});

test("decodes the uses of imported names after the edges", () => {
  const words = encode(
    [{ from: 0, kind: 0, target: 0, specifier: 1, line: 1, column: 1, wildcard: 0 }],
    ["src/features/kit/index.ts", "./kit", "DropZone", "ImportPage"],
    {
      uses: [
        { from: 1, target: 0, name: 2, declaration: 3, line: 8, column: 12, typeOnly: 0 },
        { from: 1, target: 0, name: 2, declaration: 3, line: 9, column: 1, typeOnly: 1 },
      ],
    },
  );
  const files = ["src/app/index.ts", "src/pages/import/ui/page.tsx"];
  expect(decodeUses(files)(words)).toStrictEqual([
    {
      from: "src/pages/import/ui/page.tsx",
      declaration: "ImportPage",
      target: "src/features/kit/index.ts",
      name: "DropZone",
      typeOnly: false,
      line: 8,
      column: 12,
    },
    {
      from: "src/pages/import/ui/page.tsx",
      declaration: "ImportPage",
      target: "src/features/kit/index.ts",
      name: "DropZone",
      typeOnly: true,
      line: 9,
      column: 1,
    },
  ]);
  expect(decodeGraph(files)(words)).toHaveLength(SINGLE);
  expect(decodeNotUtf8(files)(words)).toStrictEqual([]);
});
