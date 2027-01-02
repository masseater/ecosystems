import { Effect } from "effect";
import { expect, test } from "vite-plus/test";

import { mapContent } from "./map-content.ts";

/** @hime5 content-modules.test.map-content.request */
const REQUEST = { fileName: "a.my", content: "あ\nworld", positionEncoding: "utf-16" } as const;

/** @hime5 content-modules.test.map-content.single-length */
const SINGLE_LENGTH = 1;

/** @hime5 content-modules.test.map-content.issue */
const ISSUE = { start: 2, end: 7, message: "bad word" } as const;

/** @hime5 content-modules.test.map-content.format */
const FORMAT = {
  name: "my",
  extension: ".my",
  unreadable: "export {};",
  read: () => Effect.succeed({ issues: [] }),
} as const;

test("a readable file becomes TypeScript mapped to the source", () => {
  const output = mapContent(REQUEST, FORMAT, {
    code: "",
    declaration: ["export type A = ", { name: "world", start: 2, end: 7 }, ";"],
  });

  expect(output).toMatchObject({
    extension: ".ts",
    text: 'export type A = "world";',
    diagnostics: [],
  });
  expect(output.mappings).toHaveLength(SINGLE_LENGTH);
});

test("an unreadable file becomes the text of the format, with a diagnostic for each issue", () => {
  const output = mapContent(REQUEST, FORMAT, { issues: [ISSUE] });

  expect(output).toMatchObject({
    text: "export {};",
    diagnostics: [{ messageText: "bad word", start: 2, length: 5 }],
  });
});

test("a readable file can have issues too", () => {
  const output = mapContent(REQUEST, FORMAT, {
    code: "",
    declaration: ["export {};"],
    issues: [ISSUE],
  });

  expect(output.diagnostics).toHaveLength(SINGLE_LENGTH);
});
