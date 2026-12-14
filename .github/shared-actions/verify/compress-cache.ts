import { pipeline } from "node:stream/promises";
import { createZstdCompress } from "node:zlib";

await pipeline(process.stdin, createZstdCompress(), process.stdout);
