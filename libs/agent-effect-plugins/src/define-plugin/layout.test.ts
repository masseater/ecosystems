import { describe, expect, it } from "vite-plus/test";

import { formatted } from "./layout.ts";

/** @hime5 agent-effect-plugins.test.layout.short Pretty-printed JSON whose short primitive arrays should collapse to one line. */
const SHORT =
  '{\n  "args": [\n    "a",\n    "b"\n  ],\n  "nested": {\n    "keys": [\n      1,\n      2\n    ]\n  }\n}';

/** @hime5 agent-effect-plugins.test.layout.objects Pretty-printed JSON with an array of objects that must stay expanded. */
const OBJECTS = '{\n  "hooks": [\n    {\n      "type": "command"\n    }\n  ]\n}';

/** @hime5 agent-effect-plugins.test.layout.long-item String long enough that two of them on one line pass the width. */
const LONG_ITEM = "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";

/** @hime5 agent-effect-plugins.test.layout.long Pretty-printed JSON whose array would pass the width on one line and so stays expanded. */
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
