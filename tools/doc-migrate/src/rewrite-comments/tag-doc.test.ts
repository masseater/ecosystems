import { Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { rewrittenDoc } from "./tag-doc.ts";

describe("rewrittenDoc", () => {
  const rewrite = rewrittenDoc("hime5");

  it("leaves only the concept id of a value on one line", () => {
    expect(
      rewrite("/**\n * The modes a theme\n * can take.\n * @hime5 theme.mode\n */"),
    ).toStrictEqual(Option.some("/** @hime5 theme.mode */"));
  });

  it("drops a description written after the id and keeps the internal tag on its own line", () => {
    expect(rewrite("/**\n * @internal\n * @hime5 a.b What b means.\n */", "  ")).toStrictEqual(
      Option.some("/**\n   * @hime5 a.b\n   * @internal\n   */"),
    );
  });

  it("splits the tags of a block written on one line", () => {
    expect(rewrite("/** @hime5 a.b What b means. @internal */")).toStrictEqual(
      Option.some("/**\n * @hime5 a.b\n * @internal\n */"),
    );
    expect(rewrite("/** @hime5 a.b @stability experimental */")).toStrictEqual(
      Option.some("/**\n * @hime5 a.b\n * @stability experimental\n */"),
    );
  });

  it("leaves a block it already wrote as it is", () => {
    const written = "/**\n * @hime5 a.b\n * @internal\n */";

    expect(rewrite(written)).toStrictEqual(Option.some(written));
  });

  it("keeps only the internal tag of a definition without a concept", () => {
    expect(rewrite("/**\n * Reads a file.\n * @internal\n */")).toStrictEqual(
      Option.some("/** @internal */"),
    );
  });

  it("keeps the stability tag the Effect language service reads", () => {
    expect(rewrite("/**\n * Security headers.\n * @stability experimental\n */")).toStrictEqual(
      Option.some("/** @stability experimental */"),
    );
  });

  it("deletes prose and other tags", () => {
    expect(rewrite("/** Reads a file. */")).toStrictEqual(Option.none());
    expect(rewrite("/** @see elsewhere */")).toStrictEqual(Option.none());
  });
});
