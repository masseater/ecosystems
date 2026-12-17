import { PassThrough, Readable } from "node:stream";
import { zstdDecompressSync } from "node:zlib";

import { expect, test } from "vite-plus/test";

import { compressStream } from "./compress-cache.ts";

/** @hime5 ecosystems.test.compress-cache.repeat-count */
const REPEAT_COUNT = 64;

test("compressStream produces a valid zstd stream that decompresses back to the original payload", async () => {
  const original = Buffer.from("shared-actions-cache-payload\n".repeat(REPEAT_COUNT), "utf8");
  const chunks: Buffer[] = [];
  const output = new PassThrough();
  output.on("data", (chunk: Buffer) => {
    chunks.push(chunk);
  });

  await compressStream(Readable.from([original]), output);

  const compressed = Buffer.concat(chunks);

  expect(compressed.length).toBeLessThan(original.length);
  expect(zstdDecompressSync(compressed).toString("utf8")).toBe(original.toString("utf8"));
});
