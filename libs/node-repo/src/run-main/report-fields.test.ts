import { Cause, Schema } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { reportOf } from "./report.ts";

/**
 * Local alias of the Effect tagged error constructor, used to declare a sample error without a
 * message.
 */
const taggedError = Schema.TaggedError;

class ReadError extends taggedError<ReadError, { readonly brand: unique symbol }>()("ReadError", {
  directory: Schema.String,
  reason: Schema.String,
}) {}

/**
 * Failure reporter for a tool named in the report lines, used to check errors without a message.
 */
const report = reportOf("tool");

describe("failure report without a message", () => {
  test("names the error and its text fields, so that the line is never empty", () => {
    const read = Cause.fail(ReadError.make({ directory: "/x", reason: "package.json is missing" }));

    expect(report(read)).toStrictEqual([
      "tool: ReadError (directory: /x, reason: package.json is missing)",
    ]);
  });
});
