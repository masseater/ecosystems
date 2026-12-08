import { Array as Arr, Option, String as Str, pipe } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { renderDoc } from "./render.ts";

/**
 * The longest line a rendered JSDoc may take.
 * @hime5 doc-migrate.test.line-width
 */
const LINE_WIDTH = 100;

/**
 * The lines that thirty short words and the opening and closing take.
 * @hime5 doc-migrate.test.wrapped-lines
 */
const WRAPPED_LINES = 4;

/**
 * How many words the long description has.
 * @hime5 doc-migrate.test.word-count
 */
const WORD_COUNT = 30;

/**
 * A description longer than one line.
 * @hime5 doc-migrate.test.long-description
 */
const LONG_DESCRIPTION = Arr.join(Arr.replicate("word", WORD_COUNT), " ");

describe("renderDoc", () => {
  it("writes a short description and a concept on separate lines", () => {
    expect(
      renderDoc({
        indent: "",
        description: Option.some("The port the server listens on."),
        existing: Option.none(),
        tag: "hime5",
        concept: Option.some("server.port"),
      }),
    ).toBe("/**\n * The port the server listens on.\n * @hime5 server.port\n */");
  });

  it("keeps a description alone on one line", () => {
    expect(
      renderDoc({
        indent: "  ",
        description: Option.some("Reads the config."),
        existing: Option.none(),
        tag: "hime5",
        concept: Option.none(),
      }),
    ).toBe("/** Reads the config. */");
  });

  it("keeps the old description and tags when only the concept is new", () => {
    expect(
      renderDoc({
        indent: "",
        description: Option.none(),
        existing: Option.some("/**\n * The modes a theme can take.\n * @internal\n */"),
        tag: "hime5",
        concept: Option.some("theme.mode"),
      }),
    ).toBe("/**\n * The modes a theme can take.\n * @internal\n * @hime5 theme.mode\n */");
  });
});

describe("renderDoc over a one-line JSDoc", () => {
  it("keeps its tag on a line of its own under the new description", () => {
    expect(
      renderDoc({
        indent: "",
        description: Option.some("The modes a theme can take."),
        existing: Option.some("/** @internal */"),
        tag: "hime5",
        concept: Option.none(),
      }),
    ).toBe("/**\n * The modes a theme can take.\n * @internal\n */");
  });
});

describe("renderDoc with a long description", () => {
  it("wraps it at the line width", () => {
    const rendered = renderDoc({
      indent: "",
      description: Option.some(LONG_DESCRIPTION),
      existing: Option.none(),
      tag: "hime5",
      concept: Option.none(),
    });

    const lines = Str.split(rendered, "\n");

    expect(
      pipe(
        lines,
        Arr.every((line) => line.length <= LINE_WIDTH),
      ),
    ).toBe(true);
    expect(lines).toHaveLength(WRAPPED_LINES);
  });
});
