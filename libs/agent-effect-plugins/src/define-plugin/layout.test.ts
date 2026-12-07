import { describe, expect, it } from "vite-plus/test";

import { formatted } from "./layout.ts";

const SHORT =
  '{\n  "args": [\n    "a",\n    "b"\n  ],\n  "nested": {\n    "keys": [\n      1,\n      2\n    ]\n  }\n}';
const OBJECTS = '{\n  "hooks": [\n    {\n      "type": "command"\n    }\n  ]\n}';
const LONG_ITEM = "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
const LONG = `{\n  "args": [\n    "${LONG_ITEM}",\n    "${LONG_ITEM}"\n  ]\n}`;

describe("formatted", () => {
  it("puts a short array of primitives on one line", () => {
    expect(formatted(SHORT)).toBe(
      '{\n  "args": ["a", "b"],\n  "nested": {\n    "keys": [1, 2]\n  }\n}',
    );
  });

  it("keeps an array of objects as it is", () => {
    expect(formatted(OBJECTS)).toBe(OBJECTS);
  });

  it("keeps an array whose line would pass the width", () => {
    expect(formatted(LONG)).toBe(LONG);
  });
});
