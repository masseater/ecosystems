import { API } from "@r_masseater/repo-kit/compiler";
import { Array as Arr, Option, pipe } from "effect";
import { afterAll, describe, expect, it } from "vite-plus/test";

import { definitionAt, definitionsIn } from "./definitions.ts";

/**
 * The compiler that parses the cases.
 * @ya145 doc-migrate.test.api
 */
const api = new API({});

afterAll(() => {
  api.close();
});

/**
 * A module with a documented constant, a function with a nested function, and an interface.
 * @ya145 doc-migrate.test.source
 */
const SOURCE = Arr.join(
  [
    "/** The answer. */",
    "export const answer = 42;",
    "",
    "export function ask(): number {",
    "  function inner(): number {",
    "    return answer;",
    "  }",
    "  return inner();",
    "}",
    "",
    "interface Shape {",
    "  readonly size: number;",
    "}",
    "",
  ],
  "\n",
);

/**
 * The lines of the cases: where each definition starts, a line inside ask, and the empty line between.
 * @ya145 doc-migrate.test.lines
 */
const LINES = {
  answerDoc: 1,
  answer: 2,
  ask: 4,
  inner: 5,
  shape: 11,
  insideAsk: 8,
  between: 3,
} as const;

describe("definitionsIn", () => {
  it("lists module statements, functions at any depth and types with their docs", () => {
    const definitions = definitionsIn(api)("/repo/a.ts", SOURCE);
    const listed = pipe(
      definitions,
      Arr.map(({ line, kind, name, doc }) => [line, kind, name, Option.isSome(doc)]),
    );

    expect(listed).toStrictEqual([
      [LINES.answer, "const", "answer", true],
      [LINES.ask, "function", "ask", false],
      [LINES.inner, "function", "inner", false],
      [LINES.shape, "interface", "Shape", false],
    ]);
  });

  it("places a reported line on the definition that starts there or the innermost around it", () => {
    const at = definitionAt(definitionsIn(api)("/repo/a.ts", SOURCE));
    const nameAt = (line: number): Option.Option<string> =>
      at(line).pipe(Option.map(({ name }) => name));

    expect(nameAt(LINES.answerDoc)).toStrictEqual(Option.some("answer"));
    expect(nameAt(LINES.inner)).toStrictEqual(Option.some("inner"));
    expect(nameAt(LINES.insideAsk)).toStrictEqual(Option.some("ask"));
    expect(nameAt(LINES.between)).toStrictEqual(Option.none());
  });
});
