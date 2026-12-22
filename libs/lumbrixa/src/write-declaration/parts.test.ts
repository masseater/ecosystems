import { expect, test } from "vite-plus/test";

import { declarationText, segmentsOf } from "./parts.ts";

test("a name keeps the characters of the source between quotes", () => {
  const read = { content: "--abc--", declaration: [{ name: "abc", start: 2, end: 5 }] };

  expect(declarationText(read)).toBe('"abc"');
  expect(segmentsOf(read)).toMatchObject([
    { kind: "text" },
    { kind: "verbatim" },
    { kind: "text" },
  ]);
});

test("a name that needs escaping stands for its place in the source", () => {
  const read = { content: 'a"b', declaration: [{ name: 'a"b', start: 0, end: 3 }] };

  expect(segmentsOf(read)).toStrictEqual([
    { kind: "alias", text: String.raw`"a\"b"`, start: 0, end: 3 },
  ]);
});

test("a name that the source writes in another way stands for its place", () => {
  const read = { content: '"abc"', declaration: [{ name: "abc", start: 0, end: 5 }] };

  expect(segmentsOf(read)).toStrictEqual([{ kind: "alias", text: '"abc"', start: 0, end: 5 }]);
});

test("the text joins generated code, copied spans and names in order", () => {
  expect(
    declarationText({
      content: "0123456789",
      declaration: ["<", { start: 1, end: 3 }, { name: "X", start: 4, end: 5 }, ">"],
    }),
  ).toBe('<12"X">');
});
