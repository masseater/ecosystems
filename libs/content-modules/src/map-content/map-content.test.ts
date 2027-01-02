import { Effect } from "effect";
import { SpanMapKind } from "ts-content-mapper";
import { expect, test } from "vite-plus/test";

import { mapContent } from "./map-content.ts";

/** @hime5 content-modules.test.map-content.request */
const REQUEST = { fileName: "a.my", content: "あ\nworld", positionEncoding: "utf-16" } as const;

/** @hime5 content-modules.test.map-content.single-length */
const SINGLE_LENGTH = 1;

/** @hime5 content-modules.test.map-content.utf8-request */
const UTF8_REQUEST = { fileName: "a.my", content: "あ\nbad", positionEncoding: `utf-8` } as const;

/** @hime5 content-modules.test.map-content.utf8-virtual-start */
const UTF8_VIRTUAL_START = 1;

/** @hime5 content-modules.test.map-content.utf8-virtual-length */
const UTF8_VIRTUAL_LENGTH = 3;

/** @hime5 content-modules.test.map-content.utf8-original-start */
const UTF8_ORIGINAL_START = 4;

/** @hime5 content-modules.test.map-content.utf8-original-length */
const UTF8_ORIGINAL_LENGTH = 3;

/** @hime5 content-modules.test.map-content.utf8-mapping */
const UTF8_MAPPING = [
  [
    UTF8_VIRTUAL_START,
    UTF8_VIRTUAL_LENGTH,
    UTF8_ORIGINAL_START,
    UTF8_ORIGINAL_LENGTH,
    SpanMapKind.Verbatim,
  ],
] as const;

/** @hime5 content-modules.test.map-content.utf8-diagnostic */
const UTF8_DIAGNOSTIC = {
  messageText: "bad word",
  start: UTF8_ORIGINAL_START,
  length: UTF8_ORIGINAL_LENGTH,
  code: SINGLE_LENGTH,
} as const;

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

test("a utf-8 request maps names and diagnostics to byte offsets", () => {
  const output = mapContent(UTF8_REQUEST, FORMAT, {
    code: "",
    declaration: [{ name: "bad", start: 2, end: 5 }],
    issues: [{ start: 2, end: 5, message: "bad word" }],
  });

  expect(output).toStrictEqual({
    extension: ".ts",
    text: '"bad"',
    mappings: UTF8_MAPPING,
    diagnostics: [UTF8_DIAGNOSTIC],
  });
});
