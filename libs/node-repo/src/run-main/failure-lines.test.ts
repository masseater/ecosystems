import { Cause, Runtime, Schema } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { failureLines } from "./failure-lines.ts";

const taggedError = Schema.TaggedError;

class UsageError extends taggedError<UsageError, { readonly brand: unique symbol }>()(
  "UsageError",
  { message: Schema.String },
) {}

const report = failureLines("tool");

describe("failure report", () => {
  test("a failure is one line with the tool name and its message, without a stack trace", () => {
    const usage = Cause.fail(UsageError.make({ message: "usage: tool <file>" }));

    expect(report(usage)).toStrictEqual(["tool: usage: tool <file>"]);
  });

  test("a defect keeps its error name, so that a bug still reads as one", () => {
    const defect = Cause.die(new TypeError("x is not a function"));

    expect(report(defect)).toStrictEqual(["tool: TypeError: x is not a function"]);
  });

  test("an interruption alone prints nothing", () => {
    expect(report(Cause.interrupt())).toStrictEqual([]);
  });

  test("an error that says it was already reported prints nothing", () => {
    expect(report(Cause.fail({ [Runtime.errorReported]: false }))).toStrictEqual([]);
  });
});
