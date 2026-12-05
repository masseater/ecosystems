import { describe, expect, test } from "vite-plus/test";

import { toJson } from "./json-text.ts";

describe("toJson", () => {
  test("JSON にできる値はその文字列にする", () => {
    expect(toJson({ name: "value" })).toBe('{"name":"value"}');
  });

  test("JSON にできない値は String に任せる", () => {
    expect(toJson(Symbol.for("value"))).toBe("Symbol(value)");
  });
});
