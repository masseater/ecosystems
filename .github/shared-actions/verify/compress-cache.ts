import { pipeline } from "node:stream/promises";
import { createZstdCompress } from "node:zlib";

export const compressStream = (
  input: NodeJS.ReadableStream,
  output: NodeJS.WritableStream,
): Promise<void> => pipeline(input, createZstdCompress(), output);

if (import.meta.main) {
  await compressStream(process.stdin, process.stdout);
}
