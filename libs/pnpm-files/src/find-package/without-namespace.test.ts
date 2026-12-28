import { describe, expect, it } from "@effect/vitest";

import { withoutNamespace } from "./without-namespace.ts";

describe("withoutNamespace", () => {
  it.each([
    [String.raw`\\?\D:\repo\package.json`, String.raw`D:\repo\package.json`],
    [String.raw`\\?\UNC\server\share\package.json`, String.raw`\\server\share\package.json`],
    [String.raw`D:\repo\package.json`, String.raw`D:\repo\package.json`],
    [String.raw`\\server\share\package.json`, String.raw`\\server\share\package.json`],
    ["/repo/package.json", "/repo/package.json"],
  ])("turns %s into %s", (path, plain) => {
    expect(withoutNamespace(path)).toBe(plain);
  });
});
