import { Array as Arr, pipe } from "effect";
import { describe, expect, it } from "vite-plus/test";

import type { BatchItem } from "#/batch.ts";

import { batchesOf } from "./split.ts";

/**
 * The most items a batch holds in these cases.
 * @ya145 doc-migrate.test.batch-size
 */
const SIZE = 2;

/** Makes an item of the given file. */
const itemIn = (file: string): BatchItem => ({
  key: file,
  file,
  package: "root",
  line: 1,
  kind: "const",
  name: "value",
  needs: ["doc"],
  code: "",
});

describe("batchesOf", () => {
  it("starts a new batch once one is full, but keeps the items of one file together", () => {
    const items = pipe(["a", "a", "a", "b", "c"], Arr.map(itemIn));
    const files = pipe(batchesOf(items, SIZE), Arr.map(Arr.map(({ file }) => file)));

    expect(files).toStrictEqual([
      ["a", "a", "a"],
      ["b", "c"],
    ]);
  });
});
