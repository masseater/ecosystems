import { describe, expect, it } from "vite-plus/test";

import { formatted } from "./layout.ts";

/**
 * Pretty-printed JSON whose short primitive arrays should collapse to one line.
 * @hime5 agent-effect-plugins.test.layout.short
 */
const SHORT =
  '{\n  "args": [\n    "a",\n    "b"\n  ],\n  "nested": {\n    "keys": [\n      1,\n      2\n    ]\n  }\n}';

/**
 * Pretty-printed JSON with an array of objects that must stay expanded.
 * @hime5 agent-effect-plugins.test.layout.objects
 */
const OBJECTS = '{\n  "hooks": [\n    {\n      "type": "command"\n    }\n  ]\n}';

/**
 * String long enough that two of them on one line pass the width.
 * @hime5 agent-effect-plugins.test.layout.long-item
 */
const LONG_ITEM = "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";

/**
 * Pretty-printed JSON whose array would pass the width on one line and so stays expanded.
 * @hime5 agent-effect-plugins.test.layout.long
 */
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
