import { Cause, Schema } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { failureLines } from "./failure-lines.ts";

const taggedError = Schema.TaggedError;

class ReadError extends taggedError<ReadError, { readonly brand: unique symbol }>()("ReadError", {
  directory: Schema.String,
  reason: Schema.String,
}) {}

const report = failureLines("tool");

describe("failure report without a message", () => {
  test("names the error and its text fields, so that the line is never empty", () => {
    const read = Cause.fail(ReadError.make({ directory: "/x", reason: "package.json is missing" }));

    expect(report(read)).toStrictEqual([
      "tool: ReadError (directory: /x, reason: package.json is missing)",
    ]);
  });
});
